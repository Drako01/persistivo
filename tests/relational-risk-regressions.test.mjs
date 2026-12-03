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

test("migration cycles exclude downstream files and same-file references", () => {
  const other = "b".repeat(64);
  const result = reviewRelationalDependencies(
    [
      { key: hash, role: "defines", ordinal: 1, statement: 1 },
      { key: other, role: "reads", ordinal: 1, statement: 2 },
      { key: other, role: "defines", ordinal: 2, statement: 1 },
      { key: hash, role: "reads", ordinal: 2, statement: 2 },
      { key: hash, role: "reads", ordinal: 3, statement: 1 },
    ],
    [1, 2, 3, 4],
  );
  assert.deepEqual(result.cycles, [[1, 2]]);
  assert.equal(result.order, null);
  const ordered = reviewRelationalDependencies(
    [
      ref("defines", 1),
      { ...ref("reads", 1), statement: 2 },
      ref("reads", 2),
    ],
    [1, 2, 3],
  );
  assert.deepEqual(ordered.cycles, []);
  assert.deepEqual(ordered.order, [1, 3, 2]);
  assert.equal(ordered.release, "INCONCLUSIVE");
});

test("complex DML targets remain unsupported and filtered writes require review", () => {
  for (const inspect of [inspectMysql, inspectMariaDb, inspectSqlite]) {
    for (const sql of [
      "UPDATE t JOIN u ON t.id=u.id SET t.x=1 WHERE u.id=2;",
      "UPDATE t,u SET t.x=1 WHERE u.id=2;",
      "UPDATE t SET x=1 FROM u WHERE t.id=u.id;",
      "DELETE FROM t USING u WHERE t.id=u.id;",
    ])
      assert.equal(inspect(sql).status, "unsupported", sql);
    const findings = relationalRisks(
      inspect("UPDATE t SET x=1 WHERE 1=1;"),
      hash,
    );
    assert.ok(
      findings.some(
        (f) => f.id === "DML-001" && f.severity === "high",
      ),
    );
  }
});
