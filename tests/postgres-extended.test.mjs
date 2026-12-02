import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import { inspectPostgres } from "../dist/packages/core/src/lexical.js";
import { staticRisks } from "../dist/packages/core/src/risk-rules.js";

const cases = [
  [
    "CREATE TABLE t (id bigserial, value double precision, created timestamp(3) with time zone, tags text[]);",
    "create-table",
  ],
  [
    "CREATE TABLE t (id integer DEFAULT -1 NOT NULL, x text DEFAULT 'SECRET_CANARY');",
    "create-table",
  ],
  [
    "ALTER TABLE t ALTER COLUMN x SET DEFAULT 'a;''SECRET_CANARY';",
    "set-default",
  ],
  ["ALTER TABLE t ALTER COLUMN x DROP DEFAULT;", "drop-default"],
  ["ALTER TABLE t RENAME TO next;", "rename-table"],
  ["ALTER TABLE t RENAME COLUMN x TO y;", "rename-column"],
  ["ALTER TABLE t RENAME CONSTRAINT a TO b;", "rename-constraint"],
  ["UPDATE t SET x='SECRET_CANARY' WHERE x IS NULL;", "update-null-filtered"],
  ["UPDATE t SET x=-1.25;", "update-unfiltered"],
  ["DELETE FROM t WHERE x IS NOT NULL;", "delete-null-filtered"],
  ["CREATE INDEX i ON t (x DESC NULLS FIRST, y ASC);", "create-index"],
  [
    "ALTER TABLE t ADD CONSTRAINT fk FOREIGN KEY (x) REFERENCES p (id) ON DELETE CASCADE ON UPDATE SET NULL NOT VALID;",
    "add-constraint",
  ],
];
for (const [sql, kind] of cases)
  test("bounded recognition: " + kind, () => {
    const report = summarizeGrammar(sql);
    assert.equal(report.status, "partial");
    assert.equal(report.statements[0].kind, kind);
    assert.equal(report.executable, false);
    const risks = staticRisks(report, "a".repeat(64));
    assert.ok(!JSON.stringify({ report, risks }).includes("SECRET_CANARY"));
    if (kind !== "create-table") assert.ok(risks.length);
  });
for (const sql of [
  "ALTER TABLE t ALTER COLUMN x SET DEFAULT now();",
  "UPDATE t SET x='a' WHERE x IS NULL OR true;",
  "UPDATE t SET x=-NULL;",
  "CREATE INDEX i ON t (x NULLS BAD);",
  "ALTER TABLE t ADD CONSTRAINT fk FOREIGN KEY (x,y) REFERENCES p (id);",
  "ALTER TABLE t ADD CONSTRAINT fk FOREIGN KEY (x) REFERENCES p (id) ON DELETE CASCADE ON DELETE RESTRICT;",
  "CREATE TABLE t (a timestamp(9));",
  "CREATE TABLE t (a text[2]);",
  "ALTER TABLE t RENAME COLUMN x TO y CASCADE;",
])
  test("unsupported extensions stay blocked: " + sql, () => {
    const report = summarizeGrammar(sql);
    assert.equal(report.status, "unsupported");
    assert.equal(report.executable, false);
  });
test("final unterminated statement still counts toward limit", () => {
  assert.equal(
    inspectPostgres("SELECT 1;".repeat(10000) + "SELECT 2").reason,
    "STATEMENT_LIMIT",
  );
});
