import {
  sqliteInvariantMetric,
  boundServerInvariant,
} from "../dist/packages/adapters/src/m4-bound-query.js";
import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { compileRelationalPlan } from "../dist/packages/core/src/relational-plan.js";

const field = (name, primary = false) => ({
  name,
  type: "integer",
  nullable: false,
  primary,
});
const base = {
  schemaVersion: 1,
  engine: "sqlite",
  version: "3.49.1",
  setup: [
    {
      kind: "create-table",
      table: "orders",
      columns: [field("id", true), field("amount")],
    },
  ],
  up: [
    {
      kind: "insert",
      table: "orders",
      columns: ["id", "amount"],
      values: [1, 1],
    },
  ],
  down: [],
  forward: [],
  beforeChecks: [{ id: "count", kind: "count", table: "orders", expected: 0 }],
};
const aggregate = {
  id: "amount",
  kind: "exact-aggregate",
  table: "orders",
  column: "amount",
  aggregate: "sum",
  precision: "minor-units-2",
  value: "900719925474099",
  nulls: "ignore",
  expected: 0,
};
const required = {
  id: "exists",
  kind: "required-object",
  table: "orders",
  object: "table",
  expected: 1,
};
const compile = (check, patch = {}) =>
  compileRelationalPlan({ ...base, ...patch, afterChecks: [check] })
    .afterChecks[0];

test("exact integer aggregates distinguish absent, NULL, type mismatch and changed value", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE orders(amount ANY) STRICT");
    const run = (check) => sqliteInvariantMetric(db, compile(check));
    assert.equal(run(aggregate), null);
    assert.equal(run(required), 1);
    assert.equal(run({ ...required, table: "missing", expected: 0 }), 0);
    assert.equal(run({ ...required, object: "column", column: "amount" }), 1);
    db.exec("INSERT INTO orders VALUES(900719925474098),(1),(NULL)");
    assert.equal(run(aggregate), 0);
    assert.equal(run({ ...aggregate, value: "900719925474098" }), 1);
    assert.equal(run({ ...aggregate, nulls: "reject" }), null);
    assert.equal(run({ ...aggregate, aggregate: "min", value: "1" }), 0);
    assert.equal(
      run({ ...aggregate, aggregate: "max", value: "900719925474098" }),
      0,
    );
    db.exec("INSERT INTO orders VALUES('1')");
    assert.equal(run(aggregate), null);
    db.exec(
      "DELETE FROM orders; WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1025) INSERT INTO orders SELECT i FROM n",
    );
    assert.equal(run(aggregate), null);
  } finally {
    db.close();
  }
});

test("exact aggregate syntax is allowlisted and native decimals do not use binary floats", () => {
  for (const patch of [
    { aggregate: "avg" },
    { nulls: "zero" },
    { precision: "float" },
    { value: "1 OR 1=1" },
    { value: 1 },
    { value: "01" },
    { column: "amount;DROP" },
    { expected: 1 },
    { precision: "decimal-2", value: "1.00" },
    { sql: "SELECT 0" },
  ])
    assert.throws(() => compile({ ...aggregate, ...patch }));
  for (const [engine, version] of [
    ["mysql", "8.4.4"],
    ["mariadb", "11.4.5"],
  ]) {
    const check = compile(
      { ...aggregate, precision: "decimal-2", value: "-123456789.01" },
      { engine, version },
    );
    assert.match(check.sql, /SUM\(v\)=-123456789\.01/);
    assert.match(check.sql, /numeric_scale=2/);
    assert.match(
      boundServerInvariant(check),
      /EXECUTE persistivo_m4_check USING @persistivo_m4_0/,
    );
    assert.match(
      boundServerInvariant(check, true),
      /PREPARE persistivo_m4_check \(numeric\)/,
    );
    assert.match(check.sql, /LIMIT 1025/);
    assert.match(
      compile(required, { engine, version }).sql,
      /table_schema=DATABASE\(\)/,
    );
  }
  assert.throws(() => compile({ ...required, object: "function" }));
  assert.throws(() => compile({ ...required, expected: 2 }));
});
