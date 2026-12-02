import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseWorkspaceStatement,
  validateWorkspaceSequence,
} from "../dist/packages/core/src/workspace-sql.js";
import {
  expectedWorkspaceSnapshot,
  observeWorkspaceSnapshot,
  workspaceRoleExpected,
  restrictedWorkspaceArgs,
  workspaceSetup,
  emptyWorkspaceModel,
} from "../dist/packages/adapters/src/workspace-runtime-program.js";
const model = () =>
  validateWorkspaceSequence(
    [
      "CREATE TABLE orders (id integer PRIMARY KEY, ref varchar(40) UNIQUE);",
      "CREATE UNIQUE INDEX order_idx ON orders (ref,id);",
    ].map(parseWorkspaceStatement),
  );
test("workspace snapshot matches exact types, constraints and ordered unique indexes", () => {
  const m = model(),
    wanted = expectedWorkspaceSnapshot(m);
  assert.equal(wanted.tables[0].columns[1].type, "character varying(40)");
  assert.equal(wanted.indexes[0].unique, true);
  assert.equal(
    observeWorkspaceSnapshot(JSON.stringify(wanted), m).matched,
    true,
  );
  for (const mutate of [
    (x) => (x.indexes[0].unique = false),
    (x) => (x.indexes[0].valid = false),
    (x) => x.indexes[0].columns.reverse(),
    (x) => (x.tables[0].columns[0].primary = false),
    (x) => (x.tables[0].columns[1].type = "text"),
  ]) {
    const changed = structuredClone(wanted);
    mutate(changed);
    assert.equal(
      observeWorkspaceSnapshot(JSON.stringify(changed), m).matched,
      false,
    );
  }
  assert.equal(
    observeWorkspaceSnapshot('{"tables":[],"indexes":[]}', emptyWorkspaceModel)
      .matched,
    true,
  );
  assert.throws(() =>
    observeWorkspaceSnapshot('{"tables":[],"tables":[],"indexes":[]}', m),
  );
  assert.throws(() => observeWorkspaceSnapshot(" ".repeat(262145), m), /LIMIT/);
});
test("workspace role probe and commands use a dedicated direct login", () => {
  const args = restrictedWorkspaceArgs("a".repeat(64), "SELECT 1");
  assert.equal(args[args.indexOf("-U") + 1], "persistivo_workspace");
  assert.match(
    workspaceRoleExpected,
    /persistivo_workspace\|persistivo_workspace/,
  );
  assert.ok(workspaceSetup.some((s) => s.includes("NOSUPERUSER")));
  assert.ok(workspaceSetup.some((s) => s.includes("REVOKE TEMP")));
  assert.throws(() => restrictedWorkspaceArgs("wrong", "SELECT 1"));
});
