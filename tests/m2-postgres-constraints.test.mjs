import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import {
  staticRisks,
  RULE_VERSION,
} from "../dist/packages/core/src/risk-rules.js";
import { resolveEngine } from "../dist/packages/core/src/engine-registry.js";
import {
  inspectMysql,
  inspectMariaDb,
  inspectSqlite,
} from "../dist/packages/core/src/relational-lexical.js";

const digest = "a".repeat(64);
test("PostgreSQL added columns and unique indexes expose validation risk", () => {
  const sql = [
    "ALTER TABLE t ADD COLUMN n int DEFAULT 0 NOT NULL;",
    "ALTER TABLE t ADD COLUMN p int REFERENCES parent(id) ON DELETE CASCADE;",
    "CREATE UNIQUE INDEX CONCURRENTLY ix ON t(n,p);",
    'ALTER TABLE t ALTER COLUMN n TYPE varchar(20) COLLATE "C";',
  ].join("\n");
  const report = summarizeGrammar(sql);
  assert.equal(report.status, "partial");
  const [column, foreign, index, type] = report.statements;
  assert.ok(column.features.includes("not-null"));
  assert.ok(column.features.includes("default"));
  assert.ok(foreign.features.includes("foreign-key"));
  assert.ok(foreign.features.includes("referential-action"));
  assert.ok(index.features.includes("unique"));
  assert.ok(index.features.includes("composite-key"));
  assert.ok(type.features.includes("collation"));
  const findings = staticRisks(report, digest);
  for (const line of [1, 2, 3, 4])
    assert.ok(findings.some((f) => f.line === line && f.severity === "high"));
  assert.ok(findings.every((f) => f.ruleVersion === RULE_VERSION));
  assert.ok(findings.some((f) => f.id === "DDL-004" && f.line === 3));
  assert.deepEqual(
    resolveEngine("postgresql").inspect(sql).statements[0].features,
    column.features,
  );
});

test("PostgreSQL composite constraints and null-distinctness remain static", () => {
  const report = summarizeGrammar(
    "ALTER TABLE t ADD CONSTRAINT uq UNIQUE NULLS NOT DISTINCT (a,b) DEFERRABLE INITIALLY DEFERRED;",
  );
  assert.equal(report.status, "partial");
  assert.deepEqual(report.statements[0].features, [
    "unique",
    "nulls-not-distinct",
    "composite-key",
    "deferred-constraint",
  ]);
  assert.equal(report.executable, false);
});

test("backfill classification binds assignment and null predicate", () => {
  for (const inspect of [
    summarizeGrammar,
    inspectMysql,
    inspectMariaDb,
    inspectSqlite,
  ]) {
    assert.ok(
      inspect(
        "UPDATE t SET v=0 WHERE v IS NULL;",
      ).statements[0].features.includes("backfill"),
    );
    assert.ok(
      !inspect(
        "UPDATE t SET v=0 WHERE other IS NULL;",
      ).statements[0].features?.includes("backfill"),
    );
    assert.ok(
      !inspect(
        "UPDATE t SET v=0 WHERE v IS NOT NULL;",
      ).statements[0].features?.includes("backfill"),
    );
  }
});
