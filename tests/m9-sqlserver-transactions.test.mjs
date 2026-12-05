import test from "node:test";
import assert from "node:assert/strict";
import { inspectSqlServerStatic } from "../dist/packages/core/src/sqlserver-static.js";
import { reviewSqlServerTransactions } from "../dist/packages/core/src/sqlserver-transaction-review.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { createHash } from "node:crypto";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("declared transaction groups survive GO but never authorize execution", () => {
  const report = reviewSqlServerTransactions(inspectSqlServerStatic("BEGIN TRAN;\nGO\nCREATE TABLE t (id INT);\nGO\nCOMMIT;"));
  assert.equal(report.groups[0].outcome, "declared-commit");
  assert.deepEqual(report.groups[0].end, { batch: 3, statement: 1 });
  assert.equal(report.executable, false);
  const nested = reviewSqlServerTransactions(inspectSqlServerStatic("BEGIN TRAN; BEGIN TRAN; ROLLBACK;"));
  assert.equal(nested.groups[0].outcome, "unknown");
  assert.equal(nested.coverage, "unknown");
  assert.equal(reviewSqlServerTransactions(inspectSqlServerStatic("BEGIN TRAN;")).findings[0].code, "UNCLOSED_TRANSACTION");
  assert.equal(reviewSqlServerTransactions(inspectSqlServerStatic("COMMIT;")).findings[0].code, "UNMATCHED_TRANSACTION_END");
});
test("SQL Server declared framework history binds exact bytes, engine and version", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-tsql-ledger-")));
  try {
    const sql = "BEGIN TRAN; CREATE TABLE private_canary(id INT); COMMIT;";
    const sha256 = createHash("sha256").update(sql).digest("hex");
    await writeFile(join(root, "V1__initial.sql"), sql);
    const manifest = { schemaVersion: 1, kind: "framework-sql-export", framework: "flyway", engine: "sqlserver",
      version: "16.0.1000.6", entries: [{ id: "1", path: "V1__initial.sql", sha256, dependsOn: [] }] };
    const ledger = { schemaVersion: 1, engine: "sqlserver", version: manifest.version,
      ledger: { schemaVersion: 2, kind: "framework-ledger-export", framework: "flyway", coverage: "partial",
        entries: [{ id: "1", checksumKind: "raw-sha256", checksum: sha256, state: "applied" }] } };
    await writeFile(join(root, "manifest.json"), JSON.stringify(manifest));
    await writeFile(join(root, "ledger.json"), JSON.stringify(ledger));
    const args = ["sqlserver-framework", root, "manifest.json", "ledger.json"];
    const report = await dispatch(args);
    assert.equal(report.stderr, "");
    assert.equal(JSON.parse(report.stdout).ledger.matched, 1);
    assert.doesNotMatch(report.stdout, /private_canary/);
    await writeFile(join(root, "V1__initial.sql"), "DROP TABLE private_canary;");
    assert.equal((await dispatch(args)).stderr, "TSQL_FRAMEWORK_BLOCKED\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
