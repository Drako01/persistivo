import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeFramework } from "../dist/packages/adapters/src/framework-analysis.js";
import { analyzeEngineFramework } from "../dist/packages/adapters/src/engine-framework.js";
import { readFindingSource } from "../dist/packages/adapters/src/finding-source.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { render } from "../dist/packages/ui/src/panel.js";
test("framework source navigation is bound to host-only verified paths and exact SQL bytes", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-framework-source-")),
  );
  try {
    await mkdir(join(root, "sql"));
    const path = "sql/V1__secret_canary.sql",
      sql = "DROP TABLE sample;\n";
    await writeFile(join(root, path), sql);
    const sha256 = createHash("sha256").update(sql).digest("hex");
    const manifest = {
      schemaVersion: 1,
      kind: "framework-sql-export",
      framework: "flyway",
      engine: "postgresql",
      version: "16.16",
      entries: [{ id: "1", path, sha256, dependsOn: [] }],
    };
    await writeFile(join(root, "framework.json"), JSON.stringify(manifest));
    for (const analyze of [
      (root, file, cb) => analyzeFramework(root, file, cb),
      (root, file, cb) => analyzeEngineFramework(root, file, undefined, cb),
    ]) {
      let targets;
      const report = await analyze(root, "framework.json", (value) => {
        targets = value;
      });
      assert.ok(targets?.[0]);
      assert.equal(targets[0].relativePath, path);
      assert.ok(!JSON.stringify(report).includes("secret_canary"));
      const source = await readFindingSource(root, targets[0]);
      assert.equal(source.text, sql);
      const result = projectProductResult("en", "engineFramework", report);
      assert.ok(
        render("en", { kind: "product", result }, "a".repeat(32), {
          sources: targets.map(Boolean),
        }).includes('data-source-index="0"'),
      );
      assert.ok(!JSON.stringify(result).includes("secret_canary"));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
