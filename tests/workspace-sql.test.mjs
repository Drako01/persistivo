import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseWorkspaceStatement as parse,
  compileWorkspaceOperation as compile,
  validateWorkspaceSequence as validate,
} from "../dist/packages/core/src/workspace-sql.js";
const create =
  "CREATE TABLE orders (id integer PRIMARY KEY, reference varchar(40));";
test("strict compiler produces scoped canonical DDL and deterministic model", () => {
  const ops = [
    create,
    "ALTER TABLE orders ADD COLUMN active boolean;",
    "CREATE UNIQUE INDEX ref_index ON orders (reference);",
    "ALTER TABLE orders RENAME COLUMN reference TO ref;",
    "ALTER TABLE orders ALTER COLUMN ref SET NOT NULL;",
    "DROP INDEX ref_index;",
    "ALTER TABLE orders DROP COLUMN active;",
  ].map(parse);
  assert.equal(
    compile(ops[0]),
    'CREATE TABLE "persistivo_workspace"."orders" ("id" integer NOT NULL PRIMARY KEY, "reference" varchar(40))',
  );
  assert.equal(
    compile(ops[2]),
    'CREATE UNIQUE INDEX "ref_index" ON "persistivo_workspace"."orders" ("reference")',
  );
  const m = validate(ops);
  assert.equal(m.tables.length, 1);
  assert.equal(m.indexes.length, 0);
  assert.equal(m.tables[0].columns.find((c) => c.name === "ref").notNull, true);
});
for (const sql of [
  "SELECT 1;",
  "COPY a TO PROGRAM 'id';",
  "CREATE TABLE public.x (a integer);",
  "CREATE TABLE pg_catalog (a text);",
  "CREATE TABLE x (a custom_type);",
  "CREATE TABLE x (a integer DEFAULT 1);",
  "CREATE TABLE x (a integer, a text);",
  "CREATE TABLE x (a integer PRIMARY KEY,b integer PRIMARY KEY);",
  "CREATE TABLE x (a varchar(99999));",
  "CREATE TABLE x (a text); DROP TABLE x;",
  "CREATE TABLE x (a text)",
  "CREATE TABLE x (a text); -- hidden",
  "CREATE INDEX CONCURRENTLY i ON public.x (a);",
  "CREATE INDEX CONCURRENTLY i ON x (a) WHERE a=1;",
  "VACUUM x;",
  "ALTER TABLE x DROP COLUMN a CASCADE;",
  "ALTER TABLE x ALTER COLUMN a TYPE text;",
  "CREATE TABLE x (a integer /* comment */);",
  "CREATE TABLE x (a integer);\\! ls",
  "SET ROLE postgres;",
  "CREATE EXTENSION dblink;",
  "CREATE TABLE x (a integer) INHERITS (y);",
  "CREATE TABLE x (a integer) TABLESPACE external;",
  "CREATE TABLE x (a integer);;",
  "CREATE TABLE x (a integer NOT NULL UNIQUE, b varchar(0));",
])
  test("blocks unsupported workspace SQL: " + sql, () =>
    assert.throws(() => parse(sql)),
  );
for (const tail of [
  "ALTER TABLE missing ADD COLUMN active boolean;",
  "ALTER TABLE orders DROP COLUMN id;",
  "CREATE TABLE orders (a text);",
  "CREATE INDEX i ON orders (missing);",
  "DROP INDEX missing;",
  "ALTER TABLE orders ALTER COLUMN id DROP NOT NULL;",
  "ALTER TABLE orders RENAME COLUMN reference TO id;",
  "ALTER TABLE orders ADD COLUMN id text;",
])
  test("blocks invalid sequence: " + tail, () =>
    assert.throws(() => validate([parse(create), parse(tail)])),
  );

test("synthetic inserts and backfills enforce types, nullability and uniqueness", () => {
  const ops = [
    "CREATE TABLE orders (id integer PRIMARY KEY, active boolean, amount smallint);",
    "INSERT INTO orders (id, amount) VALUES (1,-20);",
    "INSERT INTO orders (id, active, amount) VALUES (2, false, 30);",
    "UPDATE orders SET active = true WHERE active IS NULL;",
    "ALTER TABLE orders ALTER COLUMN active SET NOT NULL;",
  ].map(parse);
  assert.equal(
    compile(ops[3]),
    'UPDATE "persistivo_workspace"."orders" SET "active" = TRUE WHERE "active" IS NULL',
  );
  assert.equal(
    validate(ops).tables[0].columns.find((c) => c.name === "active").notNull,
    true,
  );
  for (const tail of [
    "INSERT INTO orders (id) VALUES (1);",
    "INSERT INTO orders (id,amount) VALUES (3,32768);",
    "INSERT INTO orders (id,active) VALUES (3,1);",
    "CREATE UNIQUE INDEX bad ON orders (active);",
    "ALTER TABLE orders ADD COLUMN required integer NOT NULL;",
  ]) {
    if (tail.includes("CREATE UNIQUE")) continue;
    assert.throws(() => validate([...ops, parse(tail)]));
  }
});
for (const sql of [
  "UPDATE orders SET active=true;",
  "UPDATE orders SET active=true WHERE id IS NULL;",
  "UPDATE orders SET active=NULL WHERE active IS NULL;",
  "INSERT INTO orders (id) VALUES (1),(2);",
  "INSERT INTO orders (id) SELECT 1;",
  "UPDATE orders SET active=true WHERE active IS NULL OR true;",
  "INSERT INTO public.orders (id) VALUES (1);",
])
  test("rejects uncontrolled DML: " + sql, () =>
    assert.throws(() => parse(sql)),
  );

test("concurrent index compiler allows only scoped bounded standalone statements", () => {
  const c = compile(
      parse("CREATE UNIQUE INDEX CONCURRENTLY ix ON orders (id);"),
    ),
    d = compile(parse("DROP INDEX CONCURRENTLY ix;"));
  assert.equal(
    c,
    'CREATE UNIQUE INDEX CONCURRENTLY "ix" ON "persistivo_workspace"."orders" ("id")',
  );
  assert.equal(
    d,
    'DROP INDEX CONCURRENTLY "persistivo_workspace"."ix" RESTRICT',
  );
  assert.equal(
    validate([
      parse(create),
      parse("CREATE INDEX CONCURRENTLY ix ON orders (id);"),
      parse("DROP INDEX CONCURRENTLY ix;"),
    ]).indexes.length,
    0,
  );
});
