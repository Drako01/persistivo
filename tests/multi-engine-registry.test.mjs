import { test } from "node:test";
import assert from "node:assert/strict";
import {
  engineFamilies,
  resolveEngine,
} from "../dist/packages/core/src/engine-registry.js";
import {
  inspectMysql,
  inspectMariaDb,
  inspectSqlite,
} from "../dist/packages/core/src/relational-lexical.js";

test("registry has independent relational dialects, rejects unsupported engines and unknown versions", () => {
  assert.deepEqual(engineFamilies(), [
    "postgresql",
    "mysql",
    "mariadb",
    "sqlite",
  ]);
  assert.notEqual(resolveEngine("mysql"), resolveEngine("mariadb"));
  assert.throws(() => resolveEngine("mongodb"), /UNSUPPORTED_ENGINE/);
  assert.throws(() => resolveEngine("constructor"), /UNSUPPORTED_ENGINE/);
  assert.throws(() => resolveEngine(null), /UNSUPPORTED_ENGINE/);
  assert.throws(
    () => resolveEngine("mysql").describe("8.4"),
    /INVALID_ENGINE_VERSION/,
  );
  assert.equal(
    resolveEngine("mysql").describe("8.4.4").versionStatus,
    "candidate",
  );
  assert.equal(
    resolveEngine("mariadb").describe("8.4.4").versionStatus,
    "unknown",
  );
  assert.equal(
    resolveEngine("mariadb").describe("11.4.2").versionStatus,
    "candidate",
  );
  assert.equal(
    resolveEngine("sqlite").describe("3.46.0").capabilities.truncate.support,
    "unsupported",
  );
  assert.equal(
    resolveEngine("postgresql").describe("16.16.0").capabilities.execution
      .support,
    "partial",
  );
  assert.equal(
    resolveEngine("postgresql").inspect("CREATE TABLE t(id int);").statements[0]
      .kind,
    "create-table",
  );
});
test("SQL boundaries preserve comments, literals, offsets, and CRLF positions", () => {
  const sql =
    "# comment\r\nCREATE TABLE t (id INT, v TEXT);\r\nINSERT INTO t VALUES (1,'a;''b');";
  for (const inspect of [inspectMysql, inspectMariaDb]) {
    const result = inspect(sql);
    assert.equal(result.status, "partial");
    assert.deepEqual(
      result.statements.map((s) => [s.kind, s.line, s.column]),
      [
        ["create-table", 2, 1],
        ["insert", 3, 1],
      ],
    );
    assert.equal(
      sql.slice(result.statements[1].span.start, result.statements[1].span.end),
      "INSERT INTO t VALUES (1,'a;''b');",
    );
    assert.equal(result.statements[0].durability, "implicit-commit");
    assert.equal(result.statements[1].durability, "unknown");
    assert.equal(result.executable, false);
  }
});
test("SQLite quoting and transactional classification differ from MySQL and MariaDB", () => {
  const result = inspectSqlite(
    "--comment\nCREATE TABLE [x;y] (id INTEGER); UPDATE [x;y] SET id=2 WHERE id=1;",
  );
  assert.equal(result.status, "partial");
  assert.equal(result.statements[0].durability, "transactional");
  assert.equal(result.statements[1].kind, "update-filtered");
  assert.equal(inspectSqlite("TRUNCATE TABLE t;").status, "unsupported");
  assert.equal(
    inspectSqlite("ALTER TABLE t MODIFY x INT;").status,
    "unsupported",
  );
  assert.equal(
    inspectMysql("ALTER TABLE t MODIFY x INT;").statements[0].kind,
    "change-column-definition",
  );
  assert.equal(
    inspectMariaDb("ALTER TABLE t ADD CONSTRAINT k UNIQUE(x);").statements[0]
      .kind,
    "add-constraint-or-index",
  );
});
test("reject executable comments, unknown constructs, client commands and ambiguous mode escapes", () => {
  for (const inspect of [inspectMysql, inspectMariaDb]) {
    for (const sql of [
      "/*!80000 DROP TABLE t */",
      "/*M! DROP TABLE t */",
      "DELIMITER $$",
      "INSERT INTO t VALUES ('a\\b');",
      "LOAD DATA INFILE 'secret' INTO TABLE t;",
      "CREATE TRIGGER tr AFTER INSERT ON t FOR EACH ROW DELETE FROM t;",
    ]) {
      const result = inspect(sql);
      assert.equal(result.status, "unsupported", sql);
      assert.equal(result.executable, false);
    }
  }
  for (const sql of [
    "ATTACH DATABASE 'external.db' AS x;",
    "PRAGMA foreign_keys=OFF;",
    "SELECT load_extension('x');",
    "CREATE VIRTUAL TABLE t USING fts5(x);",
  ]) {
    assert.equal(inspectSqlite(sql).status, "unsupported", sql);
  }
  for (const sql of [
    "CREATE TABLE t (id INT;",
    "INSERT INTO t VALUES ('abc",
    "/* unterminated",
    "a\0b",
    ")",
  ])
    assert.equal(inspectSqlite(sql).status, "malformed", sql);
  assert.equal(inspectSqlite("/* nested /* comment */").status, "unsupported");
  assert.equal(
    inspectSqlite("x".repeat(5 * 1024 * 1024 + 1)).reason,
    "INPUT_LIMIT",
  );
});
test("DDL and DML categories never grant execution authority", () => {
  const sql =
    "CREATE UNIQUE INDEX ix ON t(v); DROP INDEX ix; ALTER TABLE t ADD COLUMN z INT; ALTER TABLE t DROP COLUMN z; ALTER TABLE t RENAME TO u; UPDATE u SET v=1; DELETE FROM u WHERE v=1; DELETE FROM u; DROP TABLE u;";
  const expected = [
    "create-index",
    "drop-index",
    "add-column",
    "drop-column",
    "rename",
    "update-unfiltered",
    "delete-filtered",
    "delete-unfiltered",
    "drop-table",
  ];
  for (const inspect of [inspectMysql, inspectMariaDb, inspectSqlite]) {
    const result = inspect(sql);
    assert.deepEqual(
      result.statements.map((s) => s.kind),
      expected,
    );
    assert.ok(result.statements.every((s) => !s.executable));
    assert.equal(result.statements.at(-1).risk, "destructive");
  }
});

test("relational DML only treats outer predicates as target filters", () => {
  for (const inspect of [inspectMysql, inspectMariaDb, inspectSqlite]) {
    const update = inspect(
      "UPDATE t SET v=(SELECT v FROM other WHERE id=1);",
    ).statements[0];
    assert.equal(update.kind, "unsupported");
    assert.ok(!update.features.includes("filter"));
    assert.ok(!update.features.includes("backfill"));
    const backfill = inspect("UPDATE t SET v=0 WHERE v IS NULL;").statements[0];
    assert.equal(backfill.kind, "update-filtered");
    assert.ok(backfill.features.includes("filter"));
    assert.ok(backfill.features.includes("backfill"));
    const assignment = inspect(
      "UPDATE t SET v=(x IS NULL) WHERE id=1;",
    ).statements[0];
    assert.ok(!assignment.features.includes("backfill"));
    const expression = inspect("UPDATE t SET v=0 WHERE abs(v) IS NULL;")
      .statements[0];
    assert.ok(!expression.features.includes("backfill"));
    assert.equal(
      inspect("ALTER TABLE t ADD COLUMN a INT, DROP COLUMN b;").status,
      "unsupported",
    );
  }
});
