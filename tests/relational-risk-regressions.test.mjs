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
    [ref("defines", 1), { ...ref("reads", 1), statement: 2 }, ref("reads", 2)],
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
      findings.some((f) => f.id === "DML-001" && f.severity === "high"),
    );
  }
});

test("rename moves dependency identity rather than retaining stale table", () => {
  for (const inspect of [inspectMysql, inspectMariaDb, inspectSqlite]) {
    const sql = "ALTER TABLE old_name RENAME TO new_name;";
    const report = inspect(sql);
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
  }
});

test("DDL metadata options and nullability changes require explicit review", () => {
  for (const inspect of [inspectMysql, inspectMariaDb]) {
    for (const sql of [
      "ALTER TABLE t CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;",
      "ALTER TABLE t ENGINE=InnoDB;",
      "ALTER TABLE t COLLATE=utf8mb4_bin;",
    ]) {
      const report = inspect(sql);
      assert.equal(report.statements[0].kind, "alter-table-options");
      assert.ok(relationalRisks(report, hash).some((f) => f.id === "DDL-005"));
    }
    const report = inspect("ALTER TABLE t MODIFY x INT NULL;");
    assert.ok(
      relationalRisks(report, hash).some(
        (f) => f.id === "DDL-003" && f.severity === "high",
      ),
    );
  }
});

test("malformed and multi-target DDL never receive a complete classification", () => {
  for (const inspect of [inspectMysql, inspectMariaDb, inspectSqlite]) {
    for (const sql of [
      "DROP TABLE;",
      "DROP TABLE a,b;",
      "ALTER TABLE t ADD;",
      "ALTER TABLE t RENAME TO;",
      "ALTER TABLE t RENAME COLUMN x TO y, DROP COLUMN z;",
    ])
      assert.equal(inspect(sql).status, "unsupported", sql);
    const report = inspect("UPDATE t SET x=DEFAULT WHERE y IS NOT NULL;");
    assert.ok(!relationalRisks(report, hash).some((f) => f.id === "DDL-003"));
  }
});

test("ambiguous insert conflicts and incomplete DML never receive partial classification", () => {
  for (const inspect of [inspectMysql, inspectMariaDb, inspectSqlite]) {
    for (const sql of [
      "CREATE TABLE t ();",
      "ALTER TABLE t ADD COLUMN;",
      "ALTER TABLE t DROP COLUMN;",
      "UPDATE t SET;",
      "DELETE FROM;",
      "INSERT INTO t VALUES ();",
      "INSERT INTO t VALUES (1) ON CONFLICT DO UPDATE SET x=2;",
      "INSERT INTO t VALUES (1) ON DUPLICATE KEY UPDATE x=2;",
    ])
      assert.equal(inspect(sql).status, "unsupported", sql);
  }
});

test("static scopes describe syntax rather than observed effects", () => {
  for (const inspect of [inspectMysql, inspectMariaDb, inspectSqlite]) {
    const findings = relationalRisks(
      inspect("DROP TABLE t; DELETE FROM t; UPDATE t SET x=1 WHERE x IS NULL;"),
      hash,
    );
    assert.equal(
      findings.find((f) => f.rationale === "IRREVERSIBLE_DATA_OR_OBJECT_LOSS")
        .scope,
      "schema-object",
    );
    assert.equal(
      findings.find((f) => f.rationale === "UNFILTERED_DELETE").scope,
      "rows-unfiltered",
    );
    assert.equal(
      findings.find((f) => f.rationale === "FILTER_SELECTIVITY_UNKNOWN").scope,
      "rows-filtered",
    );
  }
});

test("duplicate live definitions block dependency order without consumers", () => {
  const report = reviewRelationalDependencies([
    ref("defines", 1),
    ref("defines", 2),
    ref("defines", 3),
  ], [1, 2, 3, 4]);
  assert.deepEqual(report.unknownOrdinals, [1, 2, 3]);
  assert.equal(report.order, null);
  assert.deepEqual(report.edges, []);
  const lifecycle = reviewRelationalDependencies([
    ref("defines", 1),
    ref("drops", 2),
    ref("defines", 3),
    ref("reads", 4),
  ], [1, 2, 3, 4]);
  assert.deepEqual(lifecycle.unknownOrdinals, []);
  assert.ok(lifecycle.order);
  assert.equal(lifecycle.edges[1].to, 3);
});
