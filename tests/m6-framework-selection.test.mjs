import { test } from "node:test";
import assert from "node:assert/strict";
import { realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { previewFrameworkSelection } from "../dist/packages/adapters/src/m6-framework-selection.js";
import { saveNewReviewedConfiguration } from "../dist/packages/adapters/src/engine-config-publication.js";

test("framework manifest preview shares exact bytes with analysis and never overwrites", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-framework-selection-")),
  );
  try {
    await writeFile(
      join(root, "V1__table.sql"),
      "CREATE TABLE sample (id INTEGER PRIMARY KEY);",
    );
    const selection = {
      schemaVersion: 1,
      kind: "engine-framework-selection",
      framework: "flyway",
      engine: "mysql",
      version: "8.4.4",
      entries: [{ id: "1", path: "V1__table.sql", dependsOn: [] }],
    };
    await writeFile(join(root, "selection.json"), JSON.stringify(selection));
    const preview = await previewFrameworkSelection(root, "selection.json");
    const result = await dispatch([
      "framework-selection",
      root,
      "selection.json",
    ]);
    assert.equal(result.stderr, "");
    assert.deepEqual(JSON.parse(result.stdout), preview.manifest);
    await saveNewReviewedConfiguration(
      root,
      "framework.json",
      preview.manifest,
    );
    const analysis = await dispatch([
      "engine-framework",
      root,
      "framework.json",
    ]);
    assert.equal(analysis.stderr, "");
    assert.equal(JSON.parse(analysis.stdout).executable, false);
    await assert.rejects(() =>
      saveNewReviewedConfiguration(root, "framework.json", preview.manifest),
    );
    await writeFile(join(root, "V1__table.sql"), "DROP TABLE sample;");
    assert.equal(
      (await dispatch(["engine-framework", root, "framework.json"])).code,
      4,
    );
    selection.entries[0].id = "2";
    await writeFile(join(root, "selection.json"), JSON.stringify(selection));
    await assert.rejects(() =>
      previewFrameworkSelection(root, "selection.json"),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("manifest approval rejects source changes, cancellation and cross-workspace replay", async () => {
  const { mkdir, readFile } = await import("node:fs/promises");
  const { previewFrameworkManifest, publishFrameworkManifest } = await import(
    "../dist/packages/adapters/src/framework-manifest-publication.js"
  );
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-manifest-approval-")),
  );
  const root = join(parent, "first"),
    other = join(parent, "second");
  const selection = { kind: "sql-export", file: "selection.json" };
  try {
    for (const dir of [root, other]) {
      await mkdir(dir);
      await writeFile(join(dir, "V1__init.sql"), "SELECT 1;");
      await writeFile(
        join(dir, "selection.json"),
        JSON.stringify({
          schemaVersion: 1,
          kind: "engine-framework-selection",
          engine: "postgresql",
          version: "16.16",
          framework: "flyway",
          entries: [{ id: "1", path: "V1__init.sql", dependsOn: [] }],
        }),
      );
    }
    const first = await previewFrameworkManifest(root, selection);
    await assert.rejects(
      publishFrameworkManifest(other, selection, first.approvalSha256),
      /FRAMEWORK_SELECTION_CHANGED/,
    );
    await assert.rejects(
      publishFrameworkManifest(
        root,
        selection,
        first.approvalSha256,
        () => false,
      ),
      /ENGINE_CONFIG_CANCELLED/,
    );
    await writeFile(join(root, "V1__init.sql"), "SELECT 2;");
    assert.equal(
      (
        await dispatch([
          "framework-manifest-publish",
          root,
          selection.file,
          first.approvalSha256,
        ])
      ).code,
      4,
    );
    const preview = JSON.parse(
      (await dispatch(["framework-manifest-preview", root, selection.file]))
        .stdout,
    );
    assert.equal(
      (
        await dispatch([
          "framework-manifest-publish",
          root,
          selection.file,
          preview.approvalSha256,
        ])
      ).code,
      0,
    );
    const bytes = await readFile(join(root, "framework.json"));
    assert.equal(
      (
        await dispatch([
          "framework-manifest-publish",
          root,
          selection.file,
          preview.approvalSha256,
        ])
      ).code,
      4,
    );
    assert.deepEqual(await readFile(join(root, "framework.json")), bytes);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
