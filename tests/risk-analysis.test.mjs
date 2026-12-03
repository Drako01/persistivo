import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import {
  staticRisks,
  assessAnalysis,
} from "../dist/packages/core/src/risk-rules.js";
import {
  reviewWaiver,
  evaluatePolicy,
} from "../dist/packages/core/src/risk-policy.js";
import { summarizeAnalysis } from "../dist/packages/core/src/analysis-summary.js";
const hash = "a".repeat(64);
const cases = [
  ["ALTER TABLE t DROP COLUMN a;", "drop-column", "DDL-001"],
  ["ALTER TABLE t ADD COLUMN a integer;", "add-column", "DDL-003"],
  ["ALTER TABLE t ALTER COLUMN a TYPE bigint;", "alter-type", "DDL-002"],
  ["ALTER TABLE t ALTER COLUMN a SET NOT NULL;", "set-not-null", "DDL-003"],
  ["ALTER TABLE t ALTER COLUMN a DROP NOT NULL;", "drop-not-null", "DDL-003"],
  ["ALTER TABLE t ADD CONSTRAINT uq UNIQUE (a);", "add-constraint", "DDL-004"],
  [
    "ALTER TABLE t ADD CONSTRAINT fk FOREIGN KEY (a) REFERENCES s.p (id) NOT VALID;",
    "add-constraint",
    "DDL-004",
  ],
  ["ALTER TABLE t DROP CONSTRAINT uq;", "drop-constraint", "DDL-004"],
  ["ALTER TABLE t VALIDATE CONSTRAINT fk;", "validate-constraint", "DDL-004"],
  ["CREATE UNIQUE INDEX i ON s.t (a,b);", "create-index", "DDL-005"],
  [
    "CREATE INDEX CONCURRENTLY i ON t (a);",
    "create-index-concurrently",
    "DDL-005",
  ],
  ["DROP INDEX IF EXISTS s.i;", "drop-index", "DDL-005"],
  ["DROP INDEX CONCURRENTLY i;", "drop-index-concurrently", "DDL-005"],
  ["UPDATE t SET a=1,b=NULL;", "update-unfiltered", "DML-001"],
  ["DELETE FROM t;", "delete-unfiltered", "DML-001"],
];
for (const [sql, kind, id] of cases)
  test(kind + " " + sql, () => {
    const g = summarizeGrammar(sql);
    assert.equal(g.statements[0].kind, kind);
    assert.equal(g.executable, false);
    assert.ok(
      staticRisks(g, hash).some(
        (f) =>
          f.id === id && f.evidence === "STATIC_RISK" && f.sourceHash === hash,
      ),
    );
  });
test("unknown statements never pass policy", () => {
  for (const sql of [
    "UPDATE t SET a=1 WHERE b=2;",
    "CREATE INDEX i ON t (lower(a));",
    "ALTER TABLE t DROP COLUMN a, ADD b int;",
    "DELETE FROM t WHERE a=1;",
  ]) {
    const g = summarizeGrammar(sql);
    assert.equal(g.status, "unsupported");
    assert.equal(
      assessAnalysis(g, staticRisks(g, hash)).verdict,
      "INCONCLUSIVE",
    );
  }
});
test("comments cannot cause false destructive findings", () => {
  const g = summarizeGrammar("/* DROP TABLE t */ CREATE TABLE a (id int);");
  assert.deepEqual(staticRisks(g, hash), []);
});
test("waivers bind exact rule, hash, span and expiration and never enable execution", () => {
  const f = staticRisks(
    summarizeGrammar("ALTER TABLE t ALTER COLUMN a TYPE bigint;"),
    hash,
  )[0];
  const w = {
    ruleId: f.id,
    ruleVersion: f.ruleVersion,
    sourceHash: hash,
    start: f.span.start,
    end: f.span.end,
    owner: "reviewer",
    reason: "reviewed fixture",
    expiresAt: "2027-01-01T00:00:00.000Z",
  };
  const now = "2026-12-01T00:00:00.000Z";
  assert.equal(reviewWaiver(f, w, now), "active");
  assert.equal(
    reviewWaiver(f, { ...w, sourceHash: "b".repeat(64) }, now),
    "not-matched",
  );
  assert.equal(reviewWaiver(f, { ...w, expiresAt: now }, now), "expired");
  assert.equal(reviewWaiver(f, { ...w, reason: "" }, now), "invalid");
  assert.equal(reviewWaiver({ ...f, waivable: false }, w, now), "forbidden");
  assert.equal(evaluatePolicy([f], [w], now).release, "INCONCLUSIVE");
  assert.equal(evaluatePolicy([f], [w], now).executable, false);
});
test("summary reports unknown files and severity without runtime claims", () => {
  const grammar = summarizeGrammar("DROP TABLE t; SELECT 1;");
  const result = summarizeAnalysis([
    { grammar, findings: staticRisks(grammar, hash) },
  ]);
  assert.equal(result.severity.critical, 1);
  assert.equal(result.unknownFiles, 1);
  assert.equal(result.verdict, "INCONCLUSIVE");
});

test("direct policy review never waives ambiguous source scopes", () => {
  const f = staticRisks(summarizeGrammar("CREATE INDEX ix ON t(a);"), hash)[0];
  const w = {
    ruleId: f.id,
    ruleVersion: f.ruleVersion,
    sourceHash: hash,
    start: f.span.start,
    end: f.span.end,
    owner: "reviewer",
    reason: "reviewed fixture",
    expiresAt: "2027-01-01T00:00:00.000Z",
  };
  const now = "2026-12-01T00:00:00.000Z";
  assert.equal(evaluatePolicy([f], [w], now).decisions[0].waived, true);
  assert.ok(
    evaluatePolicy([f, { ...f }], [w], now).decisions.every((d) => !d.waived),
  );
  assert.equal(
    evaluatePolicy([f], [w, { ...w }], now).decisions[0].waived,
    false,
  );
  assert.equal(
    reviewWaiver({ ...f, severity: "critical" }, w, now),
    "forbidden",
  );
  for (const id of ["SQL-UNKNOWN", "SEC-001"])
    assert.equal(
      reviewWaiver({ ...f, id }, { ...w, ruleId: id }, now),
      "forbidden",
    );
});
