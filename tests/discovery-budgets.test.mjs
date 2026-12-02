import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { discover } from "../dist/packages/adapters/src/discovery.js";
test("aggregate statement limit applies across migration files", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-budget-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const sql = "DROP TABLE t;\n".repeat(6000);
    await writeFile(join(root, "migrations", "1_a.sql"), sql);
    await writeFile(join(root, "migrations", "2_b.sql"), sql);
    await assert.rejects(discover(root, "migrations", "16"), /ANALYSIS_LIMIT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
