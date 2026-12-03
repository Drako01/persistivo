import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { analyzeEngineFramework } from "../dist/packages/adapters/src/engine-framework.js";
import { analyzeFramework } from "../dist/packages/adapters/src/framework-analysis.js";
import { readFindingSource } from "../dist/packages/adapters/src/finding-source.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { render } from "../dist/packages/ui/src/panel.js";
const hash = (value) => createHash("sha256").update(value).digest("hex");

for (const [engine, version] of [
  ["postgresql", "16.16"],
  ["mysql", "8.4.4"],
  ["mariadb", "11.4.5"],
  ["sqlite", "3.49.1"],
]) {
  test(
    "framework SQL and declared dependencies retain source identity: " + engine,
    async () => {
      const root = await realpath(
        await mkdtemp(join(tmpdir(), "persistivo-m2-graph-")),
      );
      try {
        const sources = [
          "CREATE TABLE p (id int);",
          "CREATE TABLE c (id int, FOREIGN KEY (id) REFERENCES p(id));",
        ];
        const entries = [];
        for (const [i, sql] of sources.entries()) {
          const path = "V" + (i + 1) + "__canary.sql";
          await writeFile(join(root, path), sql);
          entries.push({
            id: String(i + 1),
            path,
            sha256: hash(sql),
            dependsOn: i ? ["1"] : [],
          });
        }
        const manifest = {
          schemaVersion: 1,
          kind: "framework-sql-export",
          framework: "flyway",
          engine,
          version,
          entries,
        };
        await writeFile(join(root, "manifest.json"), JSON.stringify(manifest));
        const run = async (legacy) => {
          let targets;
          const receive = (value) => {
            targets = value;
          };
          const result = legacy
            ? await analyzeFramework(root, "manifest.json", receive)
            : await analyzeEngineFramework(
                root,
                "manifest.json",
                undefined,
                receive,
              );
          assert.equal(result.dependencies.edges.length, 1);
          assert.equal(result.dependencyAssessment.edges.length, 2);
          assert.deepEqual(result.dependencyAssessment.order, [1, 2]);
          const ui = projectProductResult("en", "engineFramework", result);
          const table = ui.tables.find((t) => t.sourceIndexes);
          assert.equal(table.rows.length, 2);
          const index = table.sourceIndexes[1];
          assert.equal(
            (await readFindingSource(root, targets[index])).text,
            sources[1],
          );
          assert.match(
            render("en", { kind: "product", result: ui }, "a".repeat(32), {
              sources: targets.map(Boolean),
            }),
            new RegExp('data-source-index="' + index + '"'),
          );
          assert.doesNotMatch(JSON.stringify(result), /canary/);
        };
        await run(false);
        if (engine === "postgresql") await run(true);
        await writeFile(join(root, entries[1].path), "SELECT 1;");
        entries[1].sha256 = hash("SELECT 1;");
        await writeFile(join(root, "manifest.json"), JSON.stringify(manifest));
        const incomplete = await analyzeEngineFramework(root, "manifest.json");
        assert.equal(incomplete.dependencyAssessment.order, null);
        assert.deepEqual(incomplete.dependencyAssessment.unknownOrdinals, [2]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
}
