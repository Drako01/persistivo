import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseWorkspaceStatement as parse,
  validateWorkspaceState,
  workspaceDataQuery,
} from "../dist/packages/core/src/workspace-sql.js";
import { observeWorkspaceData } from "../dist/packages/adapters/src/workspace-data-evidence.js";
const state = () =>
  validateWorkspaceState(
    [
      "CREATE TABLE private_canary (id integer PRIMARY KEY, active boolean);",
      "INSERT INTO private_canary (id) VALUES (1);",
      "INSERT INTO private_canary (id,active) VALUES (2,false);",
      "UPDATE private_canary SET active=true WHERE active IS NULL;",
      "ALTER TABLE private_canary ALTER COLUMN active SET NOT NULL;",
    ].map(parse),
  );
test("exact synthetic row evidence is order-independent and redacted", async () => {
  const { data } = state();
  assert.deepEqual(data[0].rows, [
    [false, 2],
    [true, 1],
  ]);
  const evidence = await observeWorkspaceData(data, async (sql) => {
    assert.match(sql, /LIMIT 101/);
    return "[[true,1],[false,2]]";
  });
  assert.equal(evidence.matched, true);
  assert.doesNotMatch(JSON.stringify(evidence), /private_canary/);
  assert.equal(
    (await observeWorkspaceData(data, async () => "[ [true,2],[false,1] ]"))
      .matched,
    false,
  );
  assert.equal(
    (await observeWorkspaceData(data, async () => "[ [true,1] ]")).matched,
    false,
  );
  await assert.rejects(
    observeWorkspaceData(data, async () => "[ [true,1,2] ]"),
  );
  await assert.rejects(
    observeWorkspaceData(data, async () => " ".repeat(262145)),
  );
  assert.throws(() =>
    workspaceDataQuery({ table: "public.x", columns: ["id"], rows: [] }),
  );
});
test("unique indexes and schema changes preserve modeled rows", () => {
  const ops = [
    "CREATE TABLE a (id integer PRIMARY KEY, b integer);",
    "INSERT INTO a (id,b) VALUES (1,5);",
    "INSERT INTO a (id,b) VALUES (2,5);",
  ].map(parse);
  assert.throws(() =>
    validateWorkspaceState([...ops, parse("CREATE UNIQUE INDEX x ON a (b);")]),
  );
  const data = validateWorkspaceState([
    ...ops,
    parse("ALTER TABLE a RENAME COLUMN b TO c;"),
    parse("ALTER TABLE a DROP COLUMN c;"),
  ]).data;
  assert.deepEqual(data[0].rows, [[1], [2]]);
});
