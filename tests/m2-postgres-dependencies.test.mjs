import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import { staticRisks } from "../dist/packages/core/src/risk-rules.js";
import { resolveEngine } from "../dist/packages/core/src/engine-registry.js";
import { migrationSafety } from "../dist/packages/core/src/migration-safety.js";

test("PostgreSQL dependency references expose exact spans, not raw names", () => {
  const sql =
    '-- header\r\nCREATE TABLE "A" (id int PRIMARY KEY); CREATE TABLE child (id int, FOREIGN KEY (id) REFERENCES "A" (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED);';
  const result = resolveEngine("postgresql").inspect(sql);
  assert.equal(result.status, "partial");
  assert.deepEqual(
    result.statements.flatMap((s) =>
      s.references.map((r) => [r.role, sql.slice(r.span.start, r.span.end)]),
    ),
    [
      ["defines", '"A"'],
      ["defines", "child"],
      ["reads", '"A"'],
    ],
  );
  assert.equal(result.executable, false);
  assert.doesNotMatch(JSON.stringify(result), /child/);
});

test("restricted constraints and index rebuild remain static", () => {
  for (const sql of [
    "ALTER TABLE t ADD CONSTRAINT c CHECK (a IS NOT NULL) NOT VALID;",
    "ALTER TABLE t ADD CONSTRAINT c UNIQUE (a,b) DEFERRABLE INITIALLY DEFERRED;",
    "REINDEX INDEX idx;",
    "REINDEX INDEX CONCURRENTLY idx;",
  ]) {
    const result = summarizeGrammar(sql);
    assert.equal(result.status, "partial", sql);
    assert.ok(staticRisks(result, "a".repeat(64)).length);
    assert.equal(result.executable, false);
  }
  assert.equal(
    migrationSafety("reindex-concurrently").transaction,
    "OUTSIDE_TRANSACTION",
  );
  assert.equal(
    summarizeGrammar("ALTER TABLE t ADD CONSTRAINT c CHECK (f(a));").status,
    "unsupported",
  );
});

test("unrecognized grammar never exports partial dependency references", () => {
  const report = summarizeGrammar(
    "ALTER TABLE secret ADD CONSTRAINT c CHECK (f(a));",
  );
  assert.equal(report.status, "unsupported");
  assert.equal(report.statements[0].references, undefined);
  assert.doesNotMatch(JSON.stringify(report), /secret/);
});

test("table rename emits the old and new identities without guessing schema", () => {
  const sql = "ALTER TABLE old_name RENAME TO new_name;";
  const report = summarizeGrammar(sql);
  assert.deepEqual(
    report.statements[0].references.map((r) => [
      r.role,
      sql.slice(r.span.start, r.span.end),
    ]),
    [
      ["drops", "old_name"],
      ["defines", "new_name"],
    ],
  );
  assert.equal(
    summarizeGrammar("ALTER TABLE s.t RENAME TO u;").status,
    "unsupported",
  );
});

test("index lifecycle has a separate identity from table references", () => {
  const sql = "CREATE INDEX ix ON t(id); REINDEX INDEX ix; DROP INDEX ix;";
  const report = summarizeGrammar(sql);
  assert.equal(report.status, "partial");
  assert.deepEqual(
    report.statements.flatMap((s) =>
      s.references.map((r) => [
        r.role,
        r.objectKind ?? "table",
        sql.slice(r.span.start, r.span.end),
      ]),
    ),
    [
      ["defines", "index", "ix"],
      ["mutates", "table", "t"],
      ["mutates", "index", "ix"],
      ["drops", "index", "ix"],
    ],
  );
});

test("schema-qualified index ownership remains unknown without search path evidence", () => {
  const report = summarizeGrammar("CREATE INDEX ix ON s.t(id);");
  assert.equal(report.status, "partial");
  assert.ok(report.statements[0].features.includes("dependency-scope-unknown"));
  assert.ok(
    !report.statements[0].references.some((r) => r.objectKind === "index"),
  );
});
