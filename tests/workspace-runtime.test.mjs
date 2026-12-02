import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildWorkspacePlan } from "../dist/packages/adapters/src/workspace-plan.js";
import {
  workspaceReviewProgram,
  executeWorkspaceRuntime,
} from "../dist/packages/adapters/src/workspace-runtime.js";
import {
  expectedWorkspaceSnapshot,
  workspaceRoleProbe,
  workspaceRoleExpected,
  workspaceSnapshotQuery,
  emptyWorkspaceModel,
} from "../dist/packages/adapters/src/workspace-runtime-program.js";
const config = {
  engine: { version: "16.16" },
  budgets: { statementSeconds: 1 },
};
async function fixture(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-workspace-runtime-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "persistivo.json"),
      JSON.stringify({
        schemaVersion: 1,
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
        mode: "offline",
      }),
    );
    await writeFile(
      join(root, "migrations", "001_create.sql"),
      "CREATE TABLE orders (id integer PRIMARY KEY);",
    );
    await fn(await buildWorkspacePlan(root, "persistivo.json"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
function setup(plan, flags = {}) {
  let calls = 0,
    statements = 0,
    observations = 0;
  const events = [];
  const options = {
    plan,
    current: async () => !flags.stale,
    open: async (binding) => {
      assert.equal(binding.planSha256, plan.planSha256);
      return { runId: "a".repeat(32), append: async (e) => events.push(e) };
    },
    session: async (id, allowed) => ({
      execute: async (sql) => {
        assert.equal(sql, allowed[statements]);
        statements++;
        return flags.fail
          ? { kind: "sql-error", sqlState: "23502" }
          : { kind: "success" };
      },
      close: async () => true,
    }),
  };
  const context = {
    id: "b".repeat(64),
    executionSha256: "c".repeat(64),
    configSha256: "d".repeat(64),
    config,
    verify: async () => {},
    remaining: () => 10000,
    cancelled: () => false,
    run: async (args) => {
      calls++;
      const sql = args.at(-1);
      if (sql === workspaceRoleProbe)
        return flags.roleBlocked ? "blocked" : workspaceRoleExpected;
      if (sql === workspaceSnapshotQuery) {
        observations++;
        return JSON.stringify(
          expectedWorkspaceSnapshot(
            observations === 1 || flags.drift
              ? emptyWorkspaceModel
              : plan.model,
          ),
        );
      }
      if (
        typeof sql === "string" &&
        sql.startsWith("SELECT COALESCE(json_agg(r)")
      )
        return flags.dataDrift ? "[[1]]" : "[]";
      if (
        typeof sql === "string" &&
        sql.startsWith("SELECT count(*)::integer,count(*) FILTER")
      )
        return "0|0";
      return "";
    },
  };
  return {
    options,
    context,
    events,
    get calls() {
      return calls;
    },
    get statements() {
      return statements;
    },
  };
}
test("exact workspace review binds compiled statements, model and version", () =>
  fixture(async (plan) => {
    const p = workspaceReviewProgram(plan, config);
    assert.equal(p.planSha256, plan.planSha256);
    assert.deepEqual(
      p.statements,
      plan.steps.map((s) => s.sql),
    );
    assert.throws(() =>
      workspaceReviewProgram(plan, { ...config, engine: { version: "16.15" } }),
    );
    const changed = structuredClone(plan);
    changed.model.tables[0].table = "altered";
    assert.throws(() => workspaceReviewProgram(changed, config));
  }));
test("workspace execution verifies baseline, role, statements and final schema", () =>
  fixture(async (plan) => {
    const m = setup(plan),
      r = await executeWorkspaceRuntime(m.options, m.context);
    assert.equal(r.result, "PASS");
    assert.equal(r.before.matched, true);
    assert.equal(r.after.matched, true);
    assert.equal(m.events.length, 6);
    assert.equal(m.statements, 3);
    assert.equal(r.execution.commitAcknowledged, true);
    assert.equal(r.locks.length, 3);
  }));
for (const flags of [{ stale: true }, { roleBlocked: true }])
  test(
    "workspace blocks before executing reviewed SQL " + JSON.stringify(flags),
    () =>
      fixture(async (plan) => {
        const m = setup(plan, flags);
        await assert.rejects(executeWorkspaceRuntime(m.options, m.context));
        assert.equal(m.statements, 0);
      }),
  );
for (const flags of [{ drift: true }, { fail: true }, { dataDrift: true }])
  test(
    "workspace does not pass on drift or statement error " +
      JSON.stringify(flags),
    () =>
      fixture(async (plan) => {
        const m = setup(plan, flags),
          r = await executeWorkspaceRuntime(m.options, m.context);
        assert.equal(r.result, "FAIL");
      }),
  );
