import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { compileRelationalPlan } from "../dist/packages/core/src/relational-plan.js";

const field = (name, type = "integer", nullable = false, primary = false) => ({
  name,
  type,
  nullable,
  primary,
});
const fixture = (engine = "sqlite") => ({
  schemaVersion: 1,
  engine,
  version:
    engine === "sqlite" ? "3.49.1" : engine === "mysql" ? "8.4.4" : "11.4.5",
  setup: [
    {
      kind: "create-table",
      table: "orders",
      columns: [field("id", "integer", false, true), field("total")],
    },
    {
      kind: "insert",
      table: "orders",
      columns: ["id", "total"],
      values: [1, 10],
    },
  ],
  up: [
    {
      kind: "add-column",
      table: "orders",
      column: field("currency", "text", true),
    },
    {
      kind: "backfill-null",
      table: "orders",
      column: "currency",
      value: "ARS",
    },
  ],
  down: [{ kind: "drop-column", table: "orders", column: "currency" }],
  forward: [
    {
      kind: "add-column",
      table: "orders",
      column: field("currency", "text", true),
    },
    {
      kind: "backfill-null",
      table: "orders",
      column: "currency",
      value: "ARS",
    },
  ],
  beforeChecks: [
    { id: "row_count", kind: "count", table: "orders", expected: 1 },
  ],
  afterChecks: [
    { id: "row_count", kind: "count", table: "orders", expected: 1 },
    {
      id: "filled",
      kind: "null-count",
      table: "orders",
      column: "currency",
      expected: 0,
    },
  ],
});
test("typed plans preserve engine DDL semantics and do not compile SQL imports", () => {
  const s = compileRelationalPlan(fixture()),
    m = compileRelationalPlan(fixture("mysql")),
    a = compileRelationalPlan(fixture("mariadb"));
  assert.equal(s.setup[0].durability, "transactional");
  assert.match(s.setup[0].sql, /STRICT$/);
  assert.equal(m.setup[0].durability, "implicit-commit");
  assert.match(m.setup[0].sql, /ENGINE=InnoDB/);
  assert.equal(a.engine, "mariadb");
  assert.equal(m.up[1].durability, "transactional");
  assert.equal(
    s.afterChecks[1].sql,
    'SELECT COUNT(*) AS metric FROM "orders" WHERE "currency" IS NULL',
  );
  assert.throws(
    () => compileRelationalPlan({ ...fixture(), sql: "DROP DATABASE x" }),
    /INVALID_RELATIONAL_FIELDS/,
  );
  assert.throws(
    () => compileRelationalPlan({ ...fixture(), engine: "postgresql" }),
    /INVALID_RELATIONAL_PLAN/,
  );
});
test("typed compiler fails closed on identifier, scalar, unknown fields and dialect hazards", () => {
  const bad = (op) =>
    assert.throws(() => compileRelationalPlan({ ...fixture(), up: [op] }));
  bad({ kind: "insert", table: "orders;DROP", columns: ["id"], values: [1] });
  bad({ kind: "insert", table: "sqlite_master", columns: ["id"], values: [1] });
  bad({
    kind: "insert",
    table: "orders",
    columns: ["id"],
    values: ["' OR 1=1"],
  });
  bad({ kind: "insert", table: "orders", columns: ["id"], values: [1, 2] });
  bad({ kind: "backfill-null", table: "orders", column: "id", value: null });
  bad({ kind: "attach", table: "orders" });
  bad({ kind: "truncate", table: "orders" });
  bad({ kind: "drop-table", table: "orders", value: 0 });
  assert.throws(
    () => compileRelationalPlan({ ...fixture(), down: [] }),
    /INCOMPLETE_RECOVERY_PLAN/,
  );
  const mysql = compileRelationalPlan({
    ...fixture("mysql"),
    up: [{ kind: "truncate", table: "orders" }],
  });
  assert.equal(mysql.up[0].durability, "implicit-commit");
});
test("typed invariant compiler supports counts, uniqueness, ranges, sums and FK checks", () => {
  const f = fixture();
  f.afterChecks = [
    {
      id: "unique",
      kind: "duplicate-count",
      table: "orders",
      column: "id",
      expected: 0,
    },
    {
      id: "range",
      kind: "out-of-range",
      table: "orders",
      column: "total",
      min: 0,
      max: 20,
      expected: 0,
    },
    { id: "sum", kind: "sum", table: "orders", column: "total", expected: 10 },
    {
      id: "fk",
      kind: "orphan-count",
      table: "orders",
      column: "customer",
      targetTable: "customers",
      targetColumn: "id",
      expected: 0,
    },
  ];
  const p = compileRelationalPlan(f);
  assert.match(p.afterChecks[0].sql, /HAVING COUNT/);
  assert.match(p.afterChecks[1].sql, /"total"<0 OR "total">20/);
  assert.match(p.afterChecks[2].sql, /SUM/);
  assert.match(p.afterChecks[3].sql, /NOT EXISTS/);
  assert.throws(
    () =>
      compileRelationalPlan({
        ...f,
        afterChecks: [
          {
            id: "range",
            kind: "out-of-range",
            table: "orders",
            column: "total",
            min: 20,
            max: 0,
            expected: 0,
          },
        ],
      }),
    /INVALID_RANGE/,
  );
  assert.throws(
    () =>
      compileRelationalPlan({
        ...f,
        afterChecks: [f.afterChecks[0], f.afterChecks[0]],
      }),
    /DUPLICATE_CHECK_ID/,
  );
});

test("composite integrity checks observe native tuple and NULL semantics", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (tenant INTEGER, code INTEGER) STRICT;
      CREATE TABLE customers (tenant INTEGER, code INTEGER) STRICT;
      INSERT INTO customers VALUES (1, 1), (2, 2);
      INSERT INTO orders VALUES (1, 1), (1, 1), (2, 1), (2, 2),
        (1, NULL), (1, NULL), (NULL, 2), (NULL, 2);
    `);
    const duplicate = {
      id: "unique_tuple",
      kind: "tuple-duplicate-count",
      table: "orders",
      columns: ["tenant", "code"],
      nulls: "distinct",
      expected: 1,
    };
    const orphan = {
      id: "orphan_tuple",
      kind: "tuple-orphan-count",
      table: "orders",
      columns: ["tenant", "code"],
      targetTable: "customers",
      targetColumns: ["tenant", "code"],
      expected: 1,
    };
    const checks = [
      duplicate,
      { ...duplicate, id: "unique_null_equal", nulls: "equal", expected: 3 },
      orphan,
    ];
    for (const check of compileRelationalPlan({
      ...fixture(),
      afterChecks: checks,
    }).afterChecks)
      assert.equal(db.prepare(check.sql).get().metric, check.expected);
    for (const engine of ["mysql", "mariadb"]) {
      const p = compileRelationalPlan({
        ...fixture(engine),
        afterChecks: checks,
      });
      assert.match(p.afterChecks[0].sql, /GROUP BY `tenant`, `code`/);
      assert.match(p.afterChecks[2].sql, /parent\.`code`=child\.`code`/);
    }
    for (const check of [
      { ...duplicate, nulls: "implicit" },
      { ...duplicate, columns: ["tenant"] },
      { ...duplicate, columns: ["tenant", "tenant"] },
      { ...duplicate, columns: ["tenant", "code;DROP"] },
      { ...duplicate, sql: "SELECT 1" },
      { ...orphan, targetColumns: ["tenant"] },
      { ...orphan, nulls: "equal" },
      { ...orphan, expected: -1 },
    ])
      assert.throws(() =>
        compileRelationalPlan({ ...fixture(), afterChecks: [check] }),
      );
  } finally {
    db.close();
  }
});
