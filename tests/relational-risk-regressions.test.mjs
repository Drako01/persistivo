import assert from "node:assert/strict";
import { test } from "node:test";
import {
  inspectMysql,
  inspectMariaDb,
  inspectSqlite,
} from "../dist/packages/core/src/relational-lexical.js";
import {
  relationalRisks,
  reviewRelationalDependencies,
} from "../dist/packages/core/src/relational-risk.js";
import { RULE_VERSION } from "../dist/packages/core/src/risk-rules.js";

const hash = "a".repeat(64);

test("relational DML has consistent rule identifiers and conservative scope", () => {
  for (const inspect of [inspectMysql, inspectMariaDb, inspectSqlite]) {
    const findings = relationalRisks(
      inspect("DELETE FROM t; UPDATE t SET x=1 WHERE id=2;"),
      hash,
    );
    const deletion = findings.find((f) => f.rationale === "UNFILTERED_DELETE");
    assert.equal(deletion.id, "DML-001");
    assert.equal(deletion.severity, "critical");
    assert.equal(deletion.waivable, false);
    assert.equal(deletion.ruleVersion, RULE_VERSION);
    assert.ok(
      findings.some(
        (f) =>
          f.id === "DML-001" && f.rationale === "FILTER_SELECTIVITY_UNKNOWN",
      ),
    );
    assert.ok(findings.every((f) => f.evidence === "STATIC_RISK"));
  }
});

const ref = (role, ordinal) => ({ key: hash, role, ordinal, statement: 1 });

test("dropped definitions are not misreported as future references", () => {
  const result = reviewRelationalDependencies([
    ref("defines", 0),
    ref("drops", 1),
    ref("reads", 2),
    ref("defines", 3),
    ref("mutates", 4),
    ref("drops", 5),
    ref("reads", 6),
  ]);
  assert.deepEqual(
    result.edges.map((e) => [e.kind, e.to]),
    [
      ["resolved", 0],
      ["forward", 3],
      ["resolved", 3],
      ["resolved", 3],
      ["missing", null],
    ],
  );
  assert.equal(result.release, "INCONCLUSIVE");
});

test("multiple active and future definitions stay ambiguous", () => {
  const result = reviewRelationalDependencies([
    ref("reads", 1),
    ref("defines", 2),
    ref("defines", 3),
    ref("drops", 4),
    ref("reads", 5),
  ]);
  assert.deepEqual(
    result.edges.map((e) => [e.kind, e.to]),
    Array.from({ length: 3 }, () => ["ambiguous", null]),
  );
  assert.equal(result.unresolved, 3);
  assert.throws(() => reviewRelationalDependencies([ref("invalid", 1)]));
});
