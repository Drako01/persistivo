import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateWorkspaceState,
  parseWorkspaceStatement,
} from "../dist/packages/core/src/workspace-sql.js";
import {
  workspaceBackupProgram,
  independentWorkspaceSnapshot,
} from "../dist/packages/adapters/src/workspace-independent-program.js";
import {
  workspaceRoleProbe,
  workspaceRoleExpected,
  workspaceSnapshotQuery,
  expectedWorkspaceSnapshot,
} from "../dist/packages/adapters/src/workspace-runtime-program.js";
const { schema: model, data } = validateWorkspaceState(
  [
    "CREATE TABLE orders (id integer PRIMARY KEY);",
    "INSERT INTO orders (id) VALUES (1);",
  ].map(parseWorkspaceStatement),
);
test("workspace archive scope and exact role restoration are fixed", () => {
  assert.ok(
    workspaceBackupProgram.dump.includes("--schema=persistivo_workspace"),
  );
  assert.ok(workspaceBackupProgram.dump.includes("persistivo_workspace"));
  assert.ok(workspaceBackupProgram.restore.includes("--single-transaction"));
  assert.ok(
    workspaceBackupProgram.restore.includes("--role=persistivo_workspace"),
  );
  assert.match(workspaceBackupProgram.revoke, /REVOKE CREATE/);
  assert.ok(
    !workspaceBackupProgram.role.some((s) => s.startsWith("CREATE SCHEMA")),
  );
});
test("workspace backup snapshots compare exact catalog and row multiset", async () => {
  const query = async (sql) =>
    sql === workspaceRoleProbe
      ? workspaceRoleExpected
      : sql === workspaceSnapshotQuery
        ? JSON.stringify(expectedWorkspaceSnapshot(model))
        : "[[1]]";
  const a = await independentWorkspaceSnapshot({ model, data }, query);
  assert.equal(a.rows, 1);
  assert.equal(a.columns, 1);
  await assert.rejects(
    independentWorkspaceSnapshot({ model, data }, async (sql) =>
      sql === workspaceRoleProbe ? "blocked" : query(sql),
    ),
  );
  await assert.rejects(
    independentWorkspaceSnapshot({ model, data }, async (sql) =>
      sql === workspaceRoleProbe
        ? workspaceRoleExpected
        : sql === workspaceSnapshotQuery
          ? JSON.stringify(expectedWorkspaceSnapshot(model))
          : "[[2]]",
    ),
  );
});
