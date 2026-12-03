import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewCatalogFiles } from "../dist/packages/adapters/src/relational-catalog-service.js";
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
