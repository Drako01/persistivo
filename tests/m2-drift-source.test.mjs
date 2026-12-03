import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewCatalogFiles } from "../dist/packages/adapters/src/relational-catalog-service.js";
import {
  loadCatalog,
  schemaSummary,
  verifyCatalogInputs,
} from "../dist/packages/adapters/src/metadata-analysis.js";
import { rootGuard } from "../dist/packages/adapters/src/runtime-journal-store.js";
import { postgresDriftView } from "../dist/packages/adapters/src/postgres-catalog-view.js";
import { readFindingSource } from "../dist/packages/adapters/src/finding-source.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { exportProductResult } from "../dist/packages/ui/src/result-export.js";

const h = (c) => c.repeat(64);
const pg = { version: "16.16", scope: ["public"], tables: [] };
const relational = {
  schemaVersion: 1,
  family: "sqlite",
  version: "3.49.1",
  scopeSha256: h("a"),
  sourceSha256: h("b"),
  objects: [],
  omissions: ["RAW_NAMES"],
};
for (const [review, snapshot] of [
  [postgresDriftView, pg],
  [reviewCatalogFiles, relational],
]) {
  test("snapshot source navigation is private and exact-byte bound", async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "persistivo-drift-")),
    );
    try {
      const before = "PRIVATE_CANARY_before.json";
      const after = "PRIVATE_CANARY_after.json";
      const raw = JSON.stringify(snapshot);
      await writeFile(join(root, before), raw);
      await writeFile(join(root, after), raw + "\n");
      let targets;
      const report = await review(root, before, after, (value) => {
        targets = value;
      });
      assert.equal(targets.length, 2);
      assert.equal(report.driftSources[0].sha256, targets[0].sha256);
      assert.equal((await readFindingSource(root, targets[0])).text, raw);
      for (const locale of ["en", "es-AR", "pt-BR"]) {
        const result = projectProductResult(locale, "relationalDrift", report);
        const html = render(
          locale,
          { kind: "product", result },
          "a".repeat(32),
          {
            sources: [true, true],
          },
        );
        assert.match(html, /data-source-index="0"/);
        assert.match(html, /data-source-index="1"/);
        assert.doesNotMatch(html, /PRIVATE_CANARY/);
        assert.doesNotMatch(
          exportProductResult(result, locale, "json").content,
          /PRIVATE_CANARY/,
        );
      }
      await writeFile(join(root, before), raw + " ");
      await assert.rejects(readFindingSource(root, targets[0]));
      await assert.rejects(
        readFindingSource(root, {
          ...targets[1],
          relativePath: "../outside.json",
        }),
        /FINDING_SOURCE_INVALID/,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

test("PostgreSQL legacy schema summary uses exact-byte bound normalized inputs", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m2-catalog-")),
  );
  try {
    const raw = JSON.stringify(pg);
    await writeFile(join(root, "before.json"), raw);
    await writeFile(join(root, "after.json"), raw + "\n");
    const guard = await rootGuard(root);
    const before = await loadCatalog(root, "before.json");
    const after = await loadCatalog(root, "after.json");
    const inputs = [
      { file: "before.json", inputSha256: before.inputSha256 },
      { file: "after.json", inputSha256: after.inputSha256 },
    ];
    assert.notEqual(before.inputSha256, after.inputSha256);
    assert.equal(before.normalizedSha256, after.normalizedSha256);
    const report = await schemaSummary(root, "before.json", "after.json");
    assert.equal(report.comparable, true);
    assert.equal(report.beforeSha256, report.afterSha256);
    assert.deepEqual(report.changes, []);
    assert.deepEqual(report.componentChanges, []);
    assert.equal(report.driftSources.length, 2);
    assert.ok(
      report.driftSources.every((source) =>
        /^[a-f0-9]{64}$/.test(source.sha256),
      ),
    );
    assert.equal(report.verdict, "INCONCLUSIVE");
    await verifyCatalogInputs(guard, inputs);
    await writeFile(join(root, "after.json"), raw);
    await assert.rejects(verifyCatalogInputs(guard, inputs), /CATALOG_CHANGED/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
