import { exactRecord, boundedInteger, sha256 } from "./rehearsal-contract.js";
import { runtimeRunId } from "./runtime-journal.js";
export const statementLimit = 128;
export const statementKinds = [
  "setup",
  "begin",
  "role",
  "operation",
  "commit",
  "rollback",
  "disconnect",
  "snapshot",
] as const;
type Kind = (typeof statementKinds)[number];
type Expected = "OK" | "EXPECTED_ERROR";
type Result = Expected | "FAIL" | "UNKNOWN";
export type StatementSpec = {
  ordinal: number;
  group: number;
  kind: Kind;
  sha256: string;
  expected: Expected;
};
export type StatementEvent = {
  phase: "intent" | "observed";
  ordinal: number;
  statementSha256: string;
  result: Result | null;
  sqlState: string | null;
  observationSha256: string | null;
};
function fail(): never {
  throw Error("INVALID_STATEMENT_JOURNAL");
}
export function parseStatementPlan(raw: unknown) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > statementLimit)
    return fail();
  return raw.map((value, i) => {
    const r = exactRecord(value, [
      "ordinal",
      "group",
      "kind",
      "sha256",
      "expected",
    ]);
    if (
      r.ordinal !== i + 1 ||
      typeof r.kind !== "string" ||
      !statementKinds.includes(r.kind as Kind) ||
      (r.expected !== "OK" && r.expected !== "EXPECTED_ERROR") ||
      (r.expected === "EXPECTED_ERROR" && r.kind !== "operation")
    )
      return fail();
    return {
      ordinal: i + 1,
      group: boundedInteger(r.group, 0, 6),
      kind: r.kind as Kind,
      sha256: sha256(r.sha256),
      expected: r.expected as Expected,
    };
  });
}
export function parseStatementEvent(raw: unknown): StatementEvent {
  const r = exactRecord(raw, [
    "phase",
    "ordinal",
    "statementSha256",
    "result",
    "sqlState",
    "observationSha256",
  ]);
  if (r.phase !== "intent" && r.phase !== "observed") return fail();
  const result = r.result === null ? null : r.result;
  if (
    result !== null &&
    result !== "OK" &&
    result !== "EXPECTED_ERROR" &&
    result !== "FAIL" &&
    result !== "UNKNOWN"
  )
    return fail();
  if (
    r.sqlState !== null &&
    (typeof r.sqlState !== "string" || !/^[0-9A-Z]{5}$/.test(r.sqlState))
  )
    return fail();
  const observationSha256 =
    r.observationSha256 === null ? null : sha256(r.observationSha256);
  if (
    r.phase === "intent"
      ? result !== null || r.sqlState !== null || observationSha256 !== null
      : result === null
  )
    return fail();
  if (result === "EXPECTED_ERROR" && r.sqlState !== "23502") return fail();
  if ((result === "OK" || result === "UNKNOWN") && r.sqlState !== null)
    return fail();
  if (result !== "OK" && observationSha256 !== null) return fail();
  return {
    phase: r.phase,
    ordinal: boundedInteger(r.ordinal, 1, statementLimit),
    statementSha256: sha256(r.statementSha256),
    result,
    sqlState: r.sqlState as string | null,
    observationSha256,
  };
}
export function parseStatementRecord(raw: unknown) {
  const r = exactRecord(raw, [
    "schemaVersion",
    "kind",
    "runId",
    "planSha256",
    "seq",
    "previousSha256",
    "event",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "statement-checkpoint") return fail();
  return {
    schemaVersion: 1 as const,
    kind: "statement-checkpoint" as const,
    runId: runtimeRunId(r.runId),
    planSha256: sha256(r.planSha256),
    seq: boundedInteger(r.seq, 1, statementLimit * 2),
    previousSha256: r.previousSha256 === null ? null : sha256(r.previousSha256),
    event: parseStatementEvent(r.event),
  };
}
export function inspectStatementJournal(
  planInput: unknown,
  planSha256: string,
  records: readonly { entry: unknown; sha256: string }[],
) {
  const plan = parseStatementPlan(planInput);
  sha256(planSha256);
  if (!records.length || records.length > plan.length * 2) return fail();
  let runId: string | null = null,
    previous: string | null = null,
    completed = 0,
    pending = false,
    stopped = false,
    expectedErrors = 0,
    snapshots = 0,
    failed = 0,
    unknown = 0;
  for (const [i, row] of records.entries()) {
    const r = parseStatementRecord(row.entry),
      e = r.event,
      s = plan[completed];
    if (
      !s ||
      stopped ||
      r.seq !== i + 1 ||
      r.previousSha256 !== previous ||
      r.planSha256 !== planSha256 ||
      (runId !== null && runId !== r.runId) ||
      e.ordinal !== s.ordinal ||
      e.statementSha256 !== s.sha256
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
    if (
      e.result === "OK" && s.kind === "snapshot"
        ? !e.observationSha256
        : e.observationSha256 !== null
    )
      return fail();
    if (e.result === s.expected) {
      completed++;
      if (e.result === "EXPECTED_ERROR") expectedErrors++;
      if (s.kind === "snapshot") snapshots++;
    } else {
      if (e.result === "OK" || e.result === "EXPECTED_ERROR") return fail();
      stopped = true;
      if (e.result === "UNKNOWN") unknown++;
      else failed++;
    }
  }
  const complete = completed === plan.length && !pending && !stopped;
  return {
    kind: "statement-journal-review" as const,
    runId: runId!,
    planSha256,
    chainSha256: previous!,
    entries: records.length,
    planned: plan.length,
    completed,
    expectedErrors,
    snapshots,
    failed,
    unknown,
    pending,
    interrupted: !complete && !stopped,
    claimedResult: complete ? "PASS" : failed ? "FAIL" : "INCONCLUSIVE",
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    provenance: "local-unverified" as const,
    executable: false as const,
    resumeAuthorized: false as const,
    cleanupAuthorized: false as const,
  };
}
