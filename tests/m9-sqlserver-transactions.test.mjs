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
  const report = reviewSqlServerTransactions(
    inspectSqlServerStatic(
      "BEGIN TRAN;\nGO\nCREATE TABLE t (id INT);\nGO\nCOMMIT;",
    ),
  );
  assert.equal(report.groups[0].outcome, "declared-commit");
  assert.deepEqual(report.groups[0].end, { batch: 3, statement: 1 });
  assert.equal(report.executable, false);
  const nested = reviewSqlServerTransactions(
    inspectSqlServerStatic("BEGIN TRAN; BEGIN TRAN; ROLLBACK;"),
  );
  assert.equal(nested.groups[0].outcome, "unknown");
  assert.equal(nested.coverage, "unknown");
  assert.equal(
    reviewSqlServerTransactions(inspectSqlServerStatic("BEGIN TRAN;"))
      .findings[0].code,
    "UNCLOSED_TRANSACTION",
  );
  assert.equal(
    reviewSqlServerTransactions(inspectSqlServerStatic("COMMIT;")).findings[0]
      .code,
    "UNMATCHED_TRANSACTION_END",
  );
});
test("SQL Server declared framework history binds exact bytes, engine and version", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-tsql-ledger-")),
  );
  try {
    const sql = "BEGIN TRAN; CREATE TABLE private_canary(id INT); COMMIT;";
    const sha256 = createHash("sha256").update(sql).digest("hex");
    await writeFile(join(root, "V1__initial.sql"), sql);
    const manifest = {
      schemaVersion: 1,
      kind: "framework-sql-export",
      framework: "flyway",
      engine: "sqlserver",
      version: "16.0.1000.6",
      entries: [{ id: "1", path: "V1__initial.sql", sha256, dependsOn: [] }],
    };
    const ledger = {
      schemaVersion: 1,
      engine: "sqlserver",
      version: manifest.version,
      ledger: {
        schemaVersion: 2,
        kind: "framework-ledger-export",
        framework: "flyway",
        coverage: "partial",
        entries: [
          {
            id: "1",
            checksumKind: "raw-sha256",
            checksum: sha256,
            state: "applied",
          },
        ],
      },
    };
    await writeFile(join(root, "manifest.json"), JSON.stringify(manifest));
    await writeFile(join(root, "ledger.json"), JSON.stringify(ledger));
    const args = ["sqlserver-framework", root, "manifest.json", "ledger.json"];
    const report = await dispatch(args);
    assert.equal(report.stderr, "");
    assert.equal(JSON.parse(report.stdout).ledger.matched, 1);
    assert.doesNotMatch(report.stdout, /private_canary/);
    await writeFile(
      join(root, "V1__initial.sql"),
      "DROP TABLE private_canary;",
    );
    assert.equal((await dispatch(args)).stderr, "TSQL_FRAMEWORK_BLOCKED\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("SQL Server supports all seven framework native ledger contracts without native script execution", async () => {
  const { mkdir } = await import("node:fs/promises");
  const { dirname } = await import("node:path");
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-tsql-native-ledger-")),
  );
  const sql = "CREATE TABLE dbo.private_canary(id INT);";
  const sha256 = createHash("sha256").update(sql).digest("hex");
  const native = (framework, rows) => ({
    schemaVersion: 2,
    kind: "native-ledger-projection",
    framework,
    coverage: "partial",
    rows,
  });
  const state = (framework, state) => ({
    schemaVersion: 1,
    kind: "native-state-projection",
    framework,
    state,
  });
  const matrix = [
    [
      "flyway",
      "1",
      "V1__initial.sql",
      native("flyway", [
        { installed_rank: 1, version: "1", checksum: 42, success: true },
      ]),
    ],
    [
      "liquibase",
      "owner.1",
      "liquibase.sql",
      native("liquibase", [
        {
          id: "1",
          author: "owner",
          orderexecuted: 1,
          md5sum: null,
          exectype: "EXECUTED",
        },
      ]),
    ],
    [
      "prisma",
      "20261204000000",
      "20261204000000_initial/migration.sql",
      native("prisma", [
        {
          migration_name: "20261204000000_initial",
          checksum: sha256,
          finished: true,
          rolled_back: false,
        },
      ]),
    ],
    [
      "typeorm",
      "Init1760000000000",
      "typeorm.sql",
      state("typeorm", {
        rows: [
          { id: 1, timestamp: "1760000000000", name: "Init1760000000000" },
        ],
      }),
    ],
    [
      "alembic",
      "abc123",
      "alembic.sql",
      state("alembic", { heads: ["abc123"] }),
    ],
    [
      "go-migrate",
      "1",
      "001_initial.up.sql",
      state("go-migrate", { version: "1", dirty: true }),
    ],
    [
      "goose",
      "1",
      "001_initial.sql",
      state("goose", {
        rows: [
          { id: 1, version_id: "0", is_applied: true },
          { id: 2, version_id: "1", is_applied: false },
        ],
      }),
    ],
  ];
  try {
    for (const [framework, id, path, ledger] of matrix) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), sql);
      const manifest = {
        schemaVersion: 1,
        kind: "framework-sql-export",
        framework,
        engine: "sqlserver",
        version: "16.0.1000.6",
        entries: [{ id, path, sha256, dependsOn: [] }],
      };
      await writeFile(join(root, "manifest.json"), JSON.stringify(manifest));
      await writeFile(
        join(root, "ledger.json"),
        JSON.stringify({
          schemaVersion: 1,
          engine: "sqlserver",
          version: manifest.version,
          ledger,
        }),
      );
      const result = await dispatch([
        "sqlserver-framework",
        root,
        "manifest.json",
        "ledger.json",
      ]);
      assert.equal(result.stderr, "", framework);
      const report = JSON.parse(result.stdout);
      assert.equal(report.ledger.framework, framework);
      assert.equal(report.executable, false);
      assert.doesNotMatch(result.stdout, /private_canary/);
      if (framework === "go-migrate") {
        assert.equal(report.ledger.dirty, true);
        for (const locale of ["en", "es-AR", "pt-BR"])
          assert.ok(
            projectProductResult(
              locale,
              "sqlServerFramework",
              report,
            ).metrics.some((row) => row[1] === true),
          );
      }
      if (framework === "goose")
        assert.deepEqual(report.ledger.revertedOrdinals, [1]);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("bounded SQL Server savepoints are redacted, scoped and never treated as full rollback", () => {
  const sql =
    "BEGIN TRAN; SAVE TRAN private_canary;\nGO\nROLLBACK TRAN private_canary; COMMIT;";
  const statements = inspectSqlServerStatic(sql);
  const report = reviewSqlServerTransactions(statements);
  assert.equal(report.groups.length, 1);
  assert.equal(report.groups[0].outcome, "declared-commit");
  assert.equal(report.coverage, "declared-boundaries");
  assert.deepEqual(
    report.savepoints.map((v) => v.status),
    ["declared", "declared"],
  );
  assert.equal(report.savepoints[0].digest, report.savepoints[1].digest);
  assert.doesNotMatch(JSON.stringify({ statements, report }), /private_canary/);
  for (const invalid of [
    "SAVE TRAN p;",
    "BEGIN TRAN; ROLLBACK TRAN missing; COMMIT;",
    "BEGIN TRAN; SAVE TRAN p; SAVE TRAN p; COMMIT;",
    "BEGIN TRAN; SAVE TRAN p; SAVE TRAN q; ROLLBACK TRAN p; ROLLBACK TRAN q; COMMIT;",
    "BEGIN TRAN; SAVE TRAN P; ROLLBACK TRAN p; COMMIT;",
    "BEGIN TRAN; SAVE TRAN @p; COMMIT;",
    "BEGIN TRAN; SAVE TRAN p; COMMIT; BEGIN TRAN; ROLLBACK TRAN p; COMMIT;",
  ]) {
    const review = reviewSqlServerTransactions(inspectSqlServerStatic(invalid));
    assert.equal(review.coverage, "unknown", invalid);
    assert.equal(review.executable, false);
  }
});
