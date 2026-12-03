import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  normalizePostgresReviewSnapshot,
  importCatalogCapture,
} from "../dist/packages/core/src/catalog-capture.js";
import { compareSchemas } from "../dist/packages/core/src/schema-diff.js";
import { postgresDriftView } from "../dist/packages/adapters/src/postgres-catalog-view.js";
import { readFindingSource } from "../dist/packages/adapters/src/finding-source.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";

const original = JSON.parse(
  await readFile(
    new URL("../fixtures/catalog-capture.json", import.meta.url),
    "utf8",
  ),
);
const capture = { ...original, schemaVersion: 2, sourceSha256: "a".repeat(64) };
const normalize = normalizePostgresReviewSnapshot;

test("capture scope includes source fingerprint and exact omission counts", () => {
  assert.equal(importCatalogCapture(capture).provenance, "external-unverified");
  assert.equal(
    compareSchemas(normalize(capture), normalize(capture)).comparable,
    true,
  );
  for (const changed of [
    { ...capture, sourceSha256: "b".repeat(64) },
    { ...capture, omitted: { ...capture.omitted, unsupportedIndexes: 2 } },
    original,
  ])
    assert.equal(
      compareSchemas(normalize(capture), normalize(changed)).comparable,
      false,
    );
  assert.throws(() => normalize({ ...capture, sourceSha256: "bad" }));
});

test("capture drift is navigable and redacted in CLI, with unknown absence", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "m2-capture-")));
  try {
    await writeFile(join(root, "before.json"), JSON.stringify(capture));
    await writeFile(
      join(root, "after.json"),
      JSON.stringify({ ...capture, tables: [] }),
    );
    let targets;
    const diff = await postgresDriftView(
      root,
      "before.json",
      "after.json",
      (value) => {
        targets = value;
      },
    );
    assert.equal(diff.comparable, true);
    assert.equal(diff.changes.length, capture.tables.length);
    assert.ok(diff.changes.every((change) => change.certainty === "unknown"));
    assert.equal(targets.length, 2);
    assert.equal(
      JSON.parse((await readFindingSource(root, targets[0])).text).sourceSha256,
      capture.sourceSha256,
    );
    const cli = await dispatch(["compare", root, "before.json", "after.json"]);
    assert.equal(cli.code, 3);
    assert.equal(
      JSON.parse(cli.stdout).counts["only-before"],
      capture.tables.length,
    );
    assert.doesNotMatch(cli.stdout, /orders|customers|customer_id/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
