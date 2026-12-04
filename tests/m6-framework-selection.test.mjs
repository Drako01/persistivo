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
    const result = await dispatch(["framework-selection", root, "selection.json"]);
    assert.equal(result.stderr, "");
    assert.deepEqual(JSON.parse(result.stdout), preview.manifest);
    await saveNewReviewedConfiguration(root, "framework.json", preview.manifest);
    const analysis = await dispatch(["engine-framework", root, "framework.json"]);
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
    await assert.rejects(() => previewFrameworkSelection(root, "selection.json"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
