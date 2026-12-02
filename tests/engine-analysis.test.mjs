import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeEngineDirectory } from "../dist/packages/adapters/src/engine-analysis.js";
test("multi-engine analysis binds exact migration bytes without exposing SQL literals", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-engine-"),
  );
  try {
    const dir = join(root, "migrations");
    await mkdir(dir);
    await writeFile(
      join(dir, "001_initial.sql"),
      "CREATE TABLE t(id INT); INSERT INTO t VALUES ('SECRET_CANARY');",
    );
    await writeFile(
      join(dir, "003_next.sql"),
      "ALTER TABLE t ADD COLUMN c TEXT;",
    );
    for (const [engine, version] of [
      ["mysql", "8.4.4"],
      ["mariadb", "11.4.5"],
      ["sqlite", "3.49.1"],
    ]) {
      const report = await analyzeEngineDirectory(
        root,
        engine,
        version,
        "migrations",
      );
      assert.equal(report.profile.family, engine);
      assert.equal(report.totalStatements, 3);
      assert.deepEqual(report.gaps, [{ after: 1, before: 3 }]);
      assert.equal(report.migrations[0].sha256.length, 64);
      assert.equal(report.verdict, "INCONCLUSIVE");
      assert.equal(report.executable, false);
      assert.ok(!JSON.stringify(report).includes("SECRET_CANARY"));
    }
    await assert.rejects(
      () => analyzeEngineDirectory(root, "sqlite", "3.49.1", "../migrations"),
      /INVALID_DIRECTORY/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
