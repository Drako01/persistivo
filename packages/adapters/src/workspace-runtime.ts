import { checkpointRunner } from "./m4-checkpoint-runner.js";
import { captureWorkspaceRehearsal, comparableWorkspaceSnapshot } from "./workspace-rehearsal-snapshot.js";
import type { RelationalEvent } from "./relational-journal.js";
import { observePostgresInvariants } from "./postgres-invariants.js";
import {
  workspaceCatalogQuery,
  type persistWorkspaceRehearsalSnapshot,
} from "./workspace-rehearsal-snapshot.js";
import { ownedDisposable, useOwned } from "./runtime-authority.js";
import type { RecordOwnership } from "./workspace-owned-recovery.js";
import {
  workspaceLockQuery,
  parseWorkspaceLocks,
} from "./workspace-lock-observation.js";
import { workspaceDataQuery } from "../../core/src/workspace-sql.js";
import { observeWorkspaceData } from "./workspace-data-evidence.js";
import type { RuntimeConfig } from "../../core/src/runtime-contract.js";
import { DockerSqlError, type DockerCommand, type DockerWorkspaceOpen } from "./docker-local.js";
import { serverCheckMetric } from "./integrity-projection.js";
import type {
  buildWorkspacePlan,
  buildWorkspaceRecovery,
} from "./workspace-plan.js";
import type { WorkspaceEvent } from "../../core/src/workspace-journal.js";
import { hash } from "./runtime-preflight.js";
import { runWorkspaceStatements } from "./workspace-runner.js";
import { psqlArguments } from "./postgres-runtime-program.js";
import {
  workspaceSetup,
  workspaceRoleProbe,
  workspaceRoleExpected,
  restrictedWorkspaceArgs,
  workspaceSnapshotQuery,
  observeWorkspaceSnapshot,
  emptyWorkspaceModel,
  workspaceRuntimePolicy,
} from "./workspace-runtime-program.js";

export type WorkspacePlan = Awaited<ReturnType<typeof buildWorkspacePlan>>;
export type WorkspaceRuntimeOptions = {
  plan: WorkspacePlan;
  recovery?: Awaited<ReturnType<typeof buildWorkspaceRecovery>>;
  recordOwnership?: RecordOwnership;
  snapshot?: (
    binding: { runId: string; planSha256: string; targetSha256: string },
    point: "before" | "after",
    query: (sql: string) => Promise<string>,
  ) => ReturnType<typeof persistWorkspaceRehearsalSnapshot>;
  session: DockerWorkspaceOpen;
  checkpoint?: (binding: { runId: string; planSha256: string; targetSha256: string }, event: RelationalEvent) => Promise<void>;
  current: () => Promise<boolean>;
  open: (
    binding: {
      planSha256: string;
      targetSha256: string;
      executionSha256: string;
      configSha256: string;
    },
    plan: WorkspacePlan,
  ) => Promise<{ runId: string; append: (e: WorkspaceEvent) => Promise<void> }>;
};
const digest = (v: unknown) => hash(JSON.stringify(v));
export function workspaceReviewProgram(
  plan: WorkspacePlan,
  config: RuntimeConfig,
) {
  if (
    plan.manifest.version !== config.engine.version ||
    digest(plan.manifest) !== plan.planSha256 ||
    digest(plan.model) !== plan.manifest.modelSha256 ||
    digest(plan.data) !== plan.manifest.dataSha256 ||
    digest(plan.baseline) !== plan.manifest.baselineSha256 ||
    (plan.invariants ? digest(plan.invariants) : undefined) !== plan.manifest.invariantsSha256 ||
    (plan.m4 ? digest({m4:plan.m4,checkpointOrdinals:plan.checkpointOrdinals,...(plan.compensation?{compensation:plan.compensation}:{})}) : undefined) !== plan.manifest.m4Sha256 ||
    !plan.steps.length ||
    plan.steps.length !== plan.manifest.steps.length
  )
    throw Error("WORKSPACE_RUNTIME_PLAN_MISMATCH");
  for (const [i, s] of plan.steps.entries()) {
    const { sql, ...binding } = s;
    if (
      hash(sql) !== s.compiledSha256 ||
      JSON.stringify(binding) !== JSON.stringify(plan.manifest.steps[i])
    )
      throw Error("WORKSPACE_RUNTIME_PLAN_MISMATCH");
  }
  return {
    policy: workspaceRuntimePolicy,
    risks: [
      ...new Set(
        plan.steps.flatMap((step) => [
          ...(/\bCONCURRENTLY\b/.test(step.sql)
            ? ["NONTRANSACTIONAL_DDL", "PARTIAL_COMMIT"]
            : []),
          ...(/^(ALTER|DROP|CREATE)\b/.test(step.sql)
            ? ["SCHEMA_CHANGE", "LOCK_OR_CONSTRAINT_REJECTION"]
            : []),
          ...(/^(INSERT|UPDATE|DELETE)\b/.test(step.sql)
            ? ["DATA_CHANGE"]
            : []),
        ]),
      ),
    ].sort(),
    planSha256: plan.planSha256,
    manifest: plan.manifest,
    statements: plan.steps.map((s) => s.sql),
    setup: plan.manifest.stage === "up" ? workspaceSetup : [],
    roleProbe: workspaceRoleProbe,
    snapshot: workspaceSnapshotQuery,
    catalogSnapshot: workspaceCatalogQuery,
    baselineDataQueries: plan.baseline.data.map(workspaceDataQuery),
    dataQueries: plan.data.map(workspaceDataQuery),
    ...(plan.invariants ? { invariants: plan.invariants } : {}),
    ...(plan.m4 ? {m4:plan.m4, checkpointOrdinals:plan.checkpointOrdinals} : {}),
    lockProbe: workspaceLockQuery,
    recovery:
      "atomic groups plus explicitly supported standalone concurrent index DDL; verify baseline on failure; no automatic retry",
    cleanup: "owned-container-only",
  };
}
export function workspaceRuntimeReview(
  options: WorkspaceRuntimeOptions,
  config: RuntimeConfig,
) {
  const up = options.plan,
    r = options.recovery;
  if (
    up.manifest.stage !== "up" ||
    up.manifest.parentPlanSha256 !== null ||
    digest(up.baseline) !== digest({ schema: emptyWorkspaceModel, data: [] })
  )
    throw Error("WORKSPACE_UP_BASELINE_INVALID");
  const main = workspaceReviewProgram(up, config);
  if (!r) return main;
  if (
    r.up.planSha256 !== up.planSha256 ||
    r.down.manifest.stage !== "down" ||
    r.forward.manifest.stage !== "forward" ||
    r.down.manifest.parentPlanSha256 !== up.planSha256 ||
    r.forward.manifest.parentPlanSha256 !== r.down.planSha256 ||
    digest(r.down.baseline) !== digest({ schema: up.model, data: up.data }) ||
    digest(r.forward.baseline) !==
      digest({ schema: r.down.model, data: r.down.data }) ||
    digest({ schema: r.forward.model, data: r.forward.data }) !==
      digest({ schema: up.model, data: up.data })
  )
    throw Error("WORKSPACE_RECOVERY_BINDING_MISMATCH");
  return {
    ...main,
    selectionSha256: r.selectionSha256,
    recoveryStages: [
      workspaceReviewProgram(r.down, config),
      workspaceReviewProgram(r.forward, config),
    ],
  };
}
type Context = {
  id: string;
  executionSha256: string;
  configSha256: string;
  config: RuntimeConfig;
  run: DockerCommand;
  verify: () => Promise<void>;
  remaining: () => number;
  cancelled: () => boolean;
};
export async function executeWorkspaceRuntime(
  options: WorkspaceRuntimeOptions,
  ctx: Context,
) {
  workspaceRuntimeReview(options, ctx.config);
  const current = async () => {
    if (ctx.cancelled() || ctx.remaining() < 1 || !(await options.current()))
      return false;
    await ctx.verify();
    return true;
  };
  const call = async (args: readonly string[]) => {
    if (!(await current())) throw Error("WORKSPACE_RUNTIME_STALE");
    const timeout = Math.min(
      ctx.remaining(),
      ctx.config.budgets.statementSeconds * 1000,
    );
    if (timeout < 1 || ctx.cancelled())
      throw Error("WORKSPACE_RUNTIME_EXPIRED");
    return (await ctx.run(args, timeout)).trim();
  };
  const binding = hash(ctx.id);
  const authority = await ownedDisposable(binding, async () => {
    if (!(await current())) throw Error("WORKSPACE_RUNTIME_STALE");
  });
  const query = (sql: string) =>
    useOwned(authority, binding, () =>
      call(restrictedWorkspaceArgs(ctx.id, sql)),
    );
  const role = async () =>
    (await query(workspaceRoleProbe)) === workspaceRoleExpected;
  if (!(await current())) throw Error("WORKSPACE_RUNTIME_STALE");
  for (const sql of workspaceSetup)
    if ((await call(psqlArguments(ctx.id, sql))) !== "")
      throw Error("WORKSPACE_SETUP_MISMATCH");
  if (!(await role())) throw Error("WORKSPACE_ROLE_BLOCKED");
  const stage = async (plan: WorkspacePlan) => {
    if (!(await role())) throw Error("WORKSPACE_ROLE_BLOCKED");
    const before = observeWorkspaceSnapshot(
      await query(workspaceSnapshotQuery),
      plan.baseline.schema,
    );
    const baselineData = await observeWorkspaceData(plan.baseline.data, query);
    if (!before.matched || !baselineData.matched)
      throw Error("WORKSPACE_BASELINE_MISMATCH");
    const child = await options.open(
      {
        planSha256: plan.planSha256,
        targetSha256: hash(ctx.id),
        executionSha256: ctx.executionSha256,
        configSha256: ctx.configSha256,
      },
      plan,
    );
    const snapshotBinding = {
      runId: child.runId,
      planSha256: plan.planSha256,
      targetSha256: binding,
    };
    const ownedBefore = options.snapshot
      ? await options.snapshot(snapshotBinding, "before", query)
      : null;
    if (ownedBefore && !ownedBefore.complete) {
      await options
        .snapshot?.(snapshotBinding, "after", async () => {
          throw Error("WORKSPACE_BASELINE_INCOMPLETE");
        })
        .catch(() => null);
      throw Error("WORKSPACE_SNAPSHOT_INCOMPLETE");
    }
    const locks: { total: number; waiting: number }[] = [];
    let lockObservationIncomplete = false,
      extraSamples = 0;
    const checkpointObservations: {id:string;expected:number;actual:number|null;result:"PASS"|"FAIL"|"INCONCLUSIVE"}[] = [];
    const runner = checkpointRunner({
      policy: plan.m4, stage:plan.manifest.stage, targetSha256:binding,
      active:async()=>{ if (!(await current()) || !(await role())) throw Error("WORKSPACE_RUNTIME_STALE"); },
      append:async(event)=>{ if (!options.checkpoint) throw Error("M4_PG_CHECKPOINT_SINK_MISSING"); await options.checkpoint(snapshotBinding,event); },
      metric:async(check)=> check.sql==="m4-compensation-baseline" && plan.compensation ? (comparableWorkspaceSnapshot(await captureWorkspaceRehearsal(snapshotBinding,query),snapshotBinding)===plan.compensation.snapshotSha256?0:1) : (await observePostgresInvariants([check],query)).observations[0]!.actual,
      snapshot:async()=>digest(await captureWorkspaceRehearsal(snapshotBinding,query)),
      observations:checkpointObservations,
    });
    const execution = await runWorkspaceStatements(
      plan,
      {
        open: async (allowed) => {
          if (!(await current()) || !(await role()))
            throw Error("WORKSPACE_ROLE_BLOCKED");
          const session = await options.session(ctx.id, allowed);
          return {
            execute: async (sql, ms) => {
              locks.push(parseWorkspaceLocks(await query(workspaceLockQuery)));
              if (ctx.cancelled() || ctx.remaining() < 1)
                return { kind: "unknown" };
              let sample: Promise<void> | undefined,
                done = false;
              const timer = setInterval(() => {
                if (
                  done ||
                  sample ||
                  extraSamples >= 32 ||
                  ctx.cancelled() ||
                  ctx.remaining() < 1
                )
                  return;
                extraSamples++;
                sample = query(workspaceLockQuery)
                  .then((raw) => {
                    locks.push(parseWorkspaceLocks(raw));
                  })
                  .catch(() => {
                    lockObservationIncomplete = true;
                  })
                  .finally(() => {
                    sample = undefined;
                  });
              }, 250);
              try {
                return await useOwned(authority, binding, () =>
                  session.execute(sql, Math.min(ms, ctx.remaining())),
                );
              } finally {
                done = true;
                clearInterval(timer);
                await sample;
              }
            },
            abort: () => session.abort?.(),
            failureReason: () => session.failureReason?.(),
            close: () => session.close(),
          };
        },
        current: async () => (await current()) && (await role()),
        cancelled: ctx.cancelled,
        remaining: ctx.remaining,
        statementTimeoutMs: ctx.config.budgets.statementSeconds * 1000,
        ...(plan.m4 ? { boundary: runner.checkpoint } : {}),
      },
      child.append,
    );
    let rollbackVerified = false,
      after: ReturnType<typeof observeWorkspaceSnapshot> | null = null,
      data: Awaited<ReturnType<typeof observeWorkspaceData>> | null = null;
    try {
      if (!(await role())) throw Error("WORKSPACE_ROLE_BLOCKED");
      const raw = await query(workspaceSnapshotQuery);
      after = observeWorkspaceSnapshot(raw, plan.model);
      if (
        execution.result !== "PASS" &&
        execution.sessionClosed &&
        !execution.commitAcknowledged &&
        !execution.potentialPartialEffect &&
        observeWorkspaceSnapshot(raw, plan.baseline.schema).matched
      )
        rollbackVerified = (
          await observeWorkspaceData(plan.baseline.data, query)
        ).matched;
      if (after.matched && execution.result === "PASS")
        data = await observeWorkspaceData(plan.data, query);
    } catch {}
    const ownedAfter = options.snapshot
      ? await options
          .snapshot(snapshotBinding, "after", query)
          .catch(() => null)
      : null;
    const invariants = execution.result === "PASS" && plan.invariants ? await observePostgresInvariants(plan.invariants, query, async (check) => {
      if (!check.lockProbe || serverCheckMetric(check, await query(check.sql), "|") !== 1 || !(await current())) return null;
      const lock = check.lockProbe.sql, hold = check.lockProbe.holdSql;
      const handle = await useOwned(authority, binding, () => options.session(ctx.id, ["BEGIN", hold, "ROLLBACK"]));
      let actual: number | null = null;
      try {
        for (const sql of ["BEGIN", hold]) {
          if (!(await current())) return null;
          if ((await handle.execute(sql, Math.min(5000, ctx.remaining()))).kind !== "success") return null;
        }
        try {
          await query("SET lock_timeout='1000ms'; " + lock);
          actual = 0;
        } catch (error) {
          if (error instanceof DockerSqlError && error.sqlState === "55P03") actual = 1;
        }
        if ((await handle.execute("ROLLBACK", Math.min(5000, ctx.remaining()))).kind !== "success") actual = null;
      } finally {
        if (!(await handle.close().catch(() => false))) actual = null;
      }
      return (await current()) ? actual : null;
    }) : null;
    const evidenceComplete =
      !options.snapshot || !!(ownedBefore?.complete && ownedAfter?.complete);
    const observedEffect =
      !ownedBefore?.complete || !ownedAfter?.complete
        ? "UNKNOWN"
        : ownedBefore.schemaSha256 === ownedAfter.schemaSha256 &&
            ownedBefore.dataSha256 === ownedAfter.dataSha256
          ? "UNCHANGED"
          : "CHANGED";
    const result =
      execution.result === "PASS" &&
      after?.matched &&
      data?.matched &&
      evidenceComplete && (!plan.invariants || invariants?.result === "PASS")
        ? ("PASS" as const)
        : execution.result === "FAIL" ||
            (execution.result === "PASS" &&
              ((after && !after.matched) || (data && !data.matched) || invariants?.result === "FAIL"))
          ? ("FAIL" as const)
          : ("INCONCLUSIVE" as const);
    return {
      stage: plan.manifest.stage,
      runId: child.runId,
      planSha256: plan.planSha256,
      before,
      baselineData,
      after,
      data,
      ...(plan.invariants ? { invariants } : {}),
      ...(plan.m4 ? { checks:checkpointObservations } : {}),
      locks,
      lockObservationIncomplete,
      rollbackVerified,
      ownedBefore,
      ownedAfter,
      observedEffect,
      execution,
      result,
      release: "INCONCLUSIVE" as const,
    };
  };
  const first = await stage(options.plan),
    recovery: Awaited<ReturnType<typeof stage>>[] = [];
  let result = first.result;
  if (result === "PASS" && options.recovery) {
    for (const p of [options.recovery.down, options.recovery.forward]) {
      try {
        const r = await stage(p);
        recovery.push(r);
        result = r.result;
        if (result !== "PASS") break;
      } catch {
        result = "INCONCLUSIVE";
        break;
      }
    }
  }
  return { ...first, recovery, result };
}
