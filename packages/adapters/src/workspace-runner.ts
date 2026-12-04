import { executionFaultAt } from "../../core/src/m4-policy.js";
import {
  OperationError,
  type OperationFailure,
} from "../../core/src/operation-failure.js";
import type { buildWorkspacePlan } from "./workspace-plan.js";
import type { BoundedPsqlSession } from "./fixed-psql-session.js";
import type { WorkspaceEvent } from "../../core/src/workspace-journal.js";
import {
  workspaceLimits,
  workspaceSchedule,
  workspaceDurability,
} from "../../core/src/workspace-sql.js";
import { hash } from "./runtime-preflight.js";
type Plan = Awaited<ReturnType<typeof buildWorkspacePlan>>;
export type WorkspaceTransport = {
  open: (allowed: readonly string[]) => Promise<BoundedPsqlSession>;
  current: () => Promise<boolean>;
  cancelled: () => boolean;
  remaining: () => number;
  statementTimeoutMs: number;
  boundary?: (after: number) => Promise<void>;
};
// Internal runner only: caller must supply a freshly owned, isolated and approved
// target, with a dedicated non-superuser LOGIN role; never a source connection.
export async function runWorkspaceStatements(
  plan: Plan,
  transport: WorkspaceTransport,
  sink: (e: WorkspaceEvent) => Promise<void>,
) {
  const steps = plan.steps.map((s) => ({ ...s }));
  let completed = 0,
    attempted = 0,
    persisted = true,
    sessionClosed = true,
    session: BoundedPsqlSession | undefined;
  const timings: { ordinal: number; elapsedMs: number }[] = [];
  let cancellationObserved = false;
  let result: "PASS" | "FAIL" | "INCONCLUSIVE" | "BLOCKED" = "BLOCKED";
  let lastUncertain = false,
    lastFailed = false;
  const emit = async (e: WorkspaceEvent) => {
    try {
      await sink(e);
    } catch {
      persisted = false;
      throw Error("WORKSPACE_JOURNAL_WRITE_FAILED");
    }
  };
  const current = async () =>
    !transport.cancelled() &&
    transport.remaining() > 0 &&
    (await transport.current());
  try {
    if (
      workspaceSchedule(steps.map((s) => s.sql)) !==
        plan.manifest.transaction ||
      steps.length > workspaceLimits.statements ||
      !Number.isSafeInteger(transport.statementTimeoutMs) ||
      transport.statementTimeoutMs < 1 ||
      transport.statementTimeoutMs > 60000 ||
      hash(JSON.stringify(plan.manifest)) !== plan.planSha256 ||
      steps.length !== plan.manifest.steps.length ||
      steps.some(
        (s, i) => s.ordinal !== i + 1 || hash(s.sql) !== s.compiledSha256,
      )
    )
      throw Error("WORKSPACE_PLAN_MISMATCH");
    for (const [i, s] of steps.entries()) {
      const { sql, ...binding } = s;
      if (JSON.stringify(binding) !== JSON.stringify(plan.manifest.steps[i]))
        throw Error("WORKSPACE_PLAN_MISMATCH");
    }
    if (!(await current()))
      return {
        kind: "workspace-run-result" as const,
        result,
        planned: steps.length,
        attempted,
        completed,
        persisted,
        sessionClosed,
        timings,
        cancellationObserved,
        commitAcknowledged: completed === steps.length,
        ...workspaceDurability(
          steps.map((s) => s.sql),
          completed,
          lastUncertain || (attempted > completed && !lastFailed),
          lastFailed,
        ),
        release: "INCONCLUSIVE" as const,
      };
    if (plan.checkpointOrdinals?.some((x) => x.ordinal === 0)) {
      if (!transport.boundary) throw Error("M4_PG_CHECKPOINT_SINK_MISSING");
      await transport.boundary(0);
    }
    let sourceIndex = 0;
    for (const s of steps) {
      if (s.sourceOrdinal !== 0) sourceIndex++;
      const fault =
        s.sourceOrdinal !== 0
          ? executionFaultAt(plan.m4, plan.manifest.stage, sourceIndex)
          : undefined;
      if (!session) session = await transport.open(steps.map((s) => s.sql));
      if (!(await current())) {
        result = attempted ? "INCONCLUSIVE" : "BLOCKED";
        break;
      }
      const base = { ordinal: s.ordinal, compiledSha256: s.compiledSha256 };
      await emit({ ...base, phase: "intent", result: null, sqlState: null });
      let outcome: WorkspaceEvent["result"] = "UNKNOWN",
        sqlState: string | null = null;
      let failure: OperationFailure | undefined;
      try {
        const timeout = Math.min(
          transport.remaining(),
          transport.statementTimeoutMs,
        );
        if ((await current()) && timeout >= 1) {
          attempted++;
          const start = performance.now();
          const active = session;
          const watcher = setInterval(() => {
            if (transport.cancelled() || transport.remaining() < 1) {
              cancellationObserved = true;
              try {
                active.abort?.();
              } catch {}
            }
          }, 50);
          try {
            const r = await active.execute(s.sql, timeout, fault);
            if (r.kind === "success") outcome = "OK";
            else if (r.kind === "sql-error") {
              outcome = "FAIL";
              failure = "SQL";
              sqlState = /^[0-9A-Z]{5}$/.test(r.sqlState) ? r.sqlState : null;
            } else failure = active.failureReason?.() ?? "UNKNOWN";
          } finally {
            clearInterval(watcher);
            timings.push({
              ordinal: s.ordinal,
              elapsedMs: Math.max(0, Math.round(performance.now() - start)),
            });
          }
        }
      } catch (e) {
        failure = e instanceof OperationError ? e.failure : "UNKNOWN";
      }
      if (outcome === "UNKNOWN") {
        if (transport.cancelled()) failure = "CANCELLED";
        else if (transport.remaining() < 1) failure = "TIMEOUT";
        else if (!failure || failure === "SQL") failure = "UNKNOWN";
      }
      lastUncertain = outcome === "UNKNOWN";
      lastFailed = outcome === "FAIL";
      await emit({
        ...base,
        phase: "observed",
        result: outcome,
        sqlState,
        ...(failure ? { failure } : {}),
      });
      if (outcome !== "OK") {
        result = outcome === "FAIL" ? "FAIL" : "INCONCLUSIVE";
        break;
      }
      completed++;
      const checkpoint = plan.checkpointOrdinals?.find(
        (x) => x.ordinal === completed,
      );
      if (checkpoint) {
        if (!transport.boundary) throw Error("M4_PG_CHECKPOINT_SINK_MISSING");
        sessionClosed = await session.close();
        session = undefined;
        if (!sessionClosed) throw Error("M4_PG_SESSION_UNCERTAIN");
        await transport.boundary(checkpoint.after);
      }
    }
    if (completed === steps.length && (await current())) result = "PASS";
  } catch (error) {
    result =
      error instanceof Error && error.message === "M4_CHECKPOINT_FAILED"
        ? "FAIL"
        : "INCONCLUSIVE";
  } finally {
    if (session) {
      try {
        sessionClosed = await session.close();
      } catch {
        sessionClosed = false;
      }
    }
  }
  if (!sessionClosed || !persisted || cancellationObserved)
    result = "INCONCLUSIVE";
  return {
    kind: "workspace-run-result" as const,
    result,
    planned: steps.length,
    attempted,
    completed,
    persisted,
    sessionClosed,
    timings,
    cancellationObserved,
    commitAcknowledged: completed === steps.length,
    ...workspaceDurability(
      steps.map((s) => s.sql),
      completed,
      lastUncertain || (attempted > completed && !lastFailed),
      lastFailed,
    ),
    release: "INCONCLUSIVE" as const,
  };
}
