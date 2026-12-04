import {
  operationFailures,
  type OperationFailure,
} from "./operation-failure.js";
import { exactRecord, sha256, boundedInteger } from "./rehearsal-contract.js";
import { runtimeRunId } from "./runtime-journal.js";
import { workspaceLimits } from "./workspace-sql.js";
const fail = (): never => {
  throw Error("INVALID_WORKSPACE_JOURNAL");
};
export type WorkspaceStep = { ordinal: number; compiledSha256: string };
export type WorkspaceEvent = {
  phase: "intent" | "observed";
  ordinal: number;
  compiledSha256: string;
  result: "OK" | "FAIL" | "UNKNOWN" | null;
  sqlState: string | null;
  failure?: OperationFailure;
};
export function parseWorkspaceEvent(raw: unknown): WorkspaceEvent {
  const r = exactRecord(raw, [
    "phase",
    "ordinal",
    "compiledSha256",
    "result",
    "sqlState",
    ...(raw && typeof raw === "object" && Object.hasOwn(raw, "failure")
      ? ["failure"]
      : []),
  ]);
  if (r.phase !== "intent" && r.phase !== "observed") return fail();
  if (
    r.result !== null &&
    r.result !== "OK" &&
    r.result !== "FAIL" &&
    r.result !== "UNKNOWN"
  )
    return fail();
  if (
    r.sqlState !== null &&
    (typeof r.sqlState !== "string" || !/^[0-9A-Z]{5}$/.test(r.sqlState))
  )
    return fail();
  if (
    r.phase === "intent"
      ? r.result !== null || r.sqlState !== null
      : r.result === null
  )
    return fail();
  if (r.result !== "FAIL" && r.sqlState !== null) return fail();
  if (
    Object.hasOwn(r, "failure") &&
    (!operationFailures.includes(r.failure as OperationFailure) ||
      r.phase !== "observed" ||
      (r.failure === "SQL" ? r.result !== "FAIL" : r.result !== "UNKNOWN"))
  )
    return fail();
  return {
    phase: r.phase,
    ordinal: boundedInteger(r.ordinal, 1, workspaceLimits.statements),
    compiledSha256: sha256(r.compiledSha256),
    result: r.result,
    sqlState: r.sqlState as string | null,
    ...(Object.hasOwn(r, "failure")
      ? { failure: r.failure as OperationFailure }
      : {}),
  };
}
export function parseWorkspaceJournalRecord(raw: unknown) {
  const r = exactRecord(raw, [
    "schemaVersion",
    "kind",
    "runId",
    "planSha256",
    "seq",
    "previousSha256",
    "event",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "workspace-checkpoint") return fail();
  return {
    schemaVersion: 1 as const,
    kind: "workspace-checkpoint" as const,
    runId: runtimeRunId(r.runId),
    planSha256: sha256(r.planSha256),
    seq: boundedInteger(r.seq, 1, workspaceLimits.statements * 2),
    previousSha256: r.previousSha256 === null ? null : sha256(r.previousSha256),
    event: parseWorkspaceEvent(r.event),
  };
}
export function inspectWorkspaceJournal(
  planSha256: string,
  steps: readonly WorkspaceStep[],
  records: readonly { entry: unknown; sha256: string }[],
) {
  sha256(planSha256);
  if (
    !steps.length ||
    steps.length > workspaceLimits.statements ||
    !records.length ||
    records.length > steps.length * 2 ||
    steps.some((s, i) => s.ordinal !== i + 1)
  )
    return fail();
  let runId: string | null = null,
    previous: string | null = null,
    completed = 0,
    pending = false,
    failed = false,
    unknown = false;
  const failures: Partial<Record<OperationFailure, number>> = {};
  for (const [i, row] of records.entries()) {
    const r = parseWorkspaceJournalRecord(row.entry),
      s = steps[completed],
      e = r.event;
    if (
      !s ||
      failed ||
      unknown ||
      r.seq !== i + 1 ||
      r.previousSha256 !== previous ||
      r.planSha256 !== planSha256 ||
      (runId !== null && r.runId !== runId) ||
      e.ordinal !== s.ordinal ||
      e.compiledSha256 !== s.compiledSha256
    )
      return fail();
    runId = r.runId;
    previous = sha256(row.sha256);
    if (e.phase === "intent") {
      if (pending) return fail();
      pending = true;
      continue;
    }
    if (!pending) return fail();
    pending = false;
    if (e.failure) failures[e.failure] = (failures[e.failure] ?? 0) + 1;
    if (e.result === "OK") completed++;
    else if (e.result === "FAIL") failed = true;
    else unknown = true;
  }
  return {
    kind: "workspace-journal-review" as const,
    runId: runId!,
    planSha256,
    chainSha256: previous!,
    planned: steps.length,
    completed,
    entries: records.length,
    pending,
    failed,
    unknown,
    ...(Object.keys(failures).length ? { failures } : {}),
    interrupted: completed !== steps.length && !failed && !unknown,
    claimedResult:
      completed === steps.length ? "PASS" : failed ? "FAIL" : "INCONCLUSIVE",
    provenance: "local-unverified" as const,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
    resumeAuthorized: false as const,
  };
}
