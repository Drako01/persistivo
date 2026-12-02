import { boundedInteger, exactRecord, sha256 } from "./rehearsal-contract.js";

export const journalLimit = 20020;
const eventKinds = [
  "created",
  "provision-started",
  "target-recorded",
  "fixture-started",
  "fixture-ready",
  "statement-started",
  "statement-succeeded",
  "statement-failed",
  "postcheck-started",
  "postcheck-complete",
  "operation-failed",
  "cancel-requested",
  "cancelled",
  "outcome-unknown",
  "cleanup-started",
  "cleanup-complete",
  "cleanup-failed",
] as const;
type EventKind = (typeof eventKinds)[number];
type Phase =
  | "created"
  | "provisioning"
  | "target-recorded"
  | "loading-fixture"
  | "fixture-ready"
  | "applying"
  | "statement-ready"
  | "postchecking"
  | "completed"
  | "failed"
  | "cancel-pending"
  | "cancelled"
  | "unknown"
  | "cleaning"
  | "cleaned"
  | "cleanup-failed";
type Event = {
  seq: number;
  at: string;
  kind: EventKind;
  targetSha256: string | null;
  statement: number | null;
};
function invalid(): never {
  throw new Error("INVALID_RUN_JOURNAL");
}
function utc(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  )
    return invalid();
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf()) || date.toISOString() !== value)
    return invalid();
  return value;
}
function parseEvent(value: unknown, sequence: number): Event {
  const r = exactRecord(value, [
    "seq",
    "at",
    "kind",
    "targetSha256",
    "statement",
  ]);
  if (
    r.seq !== sequence ||
    typeof r.kind !== "string" ||
    !eventKinds.includes(r.kind as EventKind)
  )
    return invalid();
  const kind = r.kind as EventKind,
    at = utc(r.at);
  const targetSha256 = r.targetSha256 === null ? null : sha256(r.targetSha256);
  const statement =
    r.statement === null ? null : boundedInteger(r.statement, 1, 10000);
  return { seq: sequence, at, kind, targetSha256, statement };
}
const inPhase = (phase: Phase, allowed: readonly Phase[]) =>
  allowed.includes(phase);
const active: readonly Phase[] = [
  "provisioning",
  "loading-fixture",
  "applying",
  "postchecking",
  "cancel-pending",
];
// Strict replay of externally declared events. A journal is not proof of execution,
// resource ownership, cleanup, or a capability to resume a mutation.
export function inspectRunJournal(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "runId",
    "planSha256",
    "statementCount",
    "events",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "disposable-run-journal")
    return invalid();
  const runId = sha256(r.runId),
    planSha256 = sha256(r.planSha256),
    statementCount = boundedInteger(r.statementCount, 0, 10000);
  if (
    !Array.isArray(r.events) ||
    r.events.length < 1 ||
    r.events.length > journalLimit
  )
    return invalid();
  const events = r.events.map((v, i) => parseEvent(v, i + 1));
  let phase: Phase = "created",
    target: string | null = null,
    pending: number | null = null,
    completedStatements = 0,
    failedStatements = 0;
  let lastAt = "",
    cancelRequested = false,
    cleanupAttempted = false,
    resourceUncertain = false;
  let terminalOutcome:
    | "none"
    | "completed"
    | "failed"
    | "cancelled"
    | "unknown" = "none";
  for (const e of events) {
    if (e.at < lastAt) return invalid();
    lastAt = e.at;
    if (e.seq === 1) {
      if (
        e.kind !== "created" ||
        e.targetSha256 !== null ||
        e.statement !== null
      )
        return invalid();
      continue;
    }
    if (e.kind === "target-recorded") {
      if (
        phase !== "provisioning" ||
        target !== null ||
        e.targetSha256 === null ||
        e.statement !== null
      )
        return invalid();
      target = e.targetSha256;
      resourceUncertain = false;
      phase = "target-recorded";
      continue;
    }
    if (e.targetSha256 !== target) return invalid();
    const statementEvent = [
      "statement-started",
      "statement-succeeded",
      "statement-failed",
    ].includes(e.kind);
    if (statementEvent !== (e.statement !== null)) return invalid();
    switch (e.kind) {
      case "created":
        return invalid();
      case "provision-started":
        if (phase !== "created") return invalid();
        phase = "provisioning";
        resourceUncertain = true;
        break;
      case "fixture-started":
        if (phase !== "target-recorded") return invalid();
        phase = "loading-fixture";
        break;
      case "fixture-ready":
        if (phase !== "loading-fixture") return invalid();
        phase = "fixture-ready";
        break;
      case "statement-started":
        if (
          !inPhase(phase, ["fixture-ready", "statement-ready"]) ||
          pending !== null ||
          e.statement !== completedStatements + 1 ||
          e.statement! > statementCount
        )
          return invalid();
        pending = e.statement;
        phase = "applying";
        break;
      case "statement-succeeded":
        if (phase !== "applying" || pending !== e.statement) return invalid();
        pending = null;
        completedStatements++;
        phase = "statement-ready";
        break;
      case "statement-failed":
        if (phase !== "applying" || pending !== e.statement) return invalid();
        pending = null;
        failedStatements++;
        phase = "failed";
        terminalOutcome = "failed";
        break;
      case "postcheck-started":
        if (
          !inPhase(phase, ["fixture-ready", "statement-ready"]) ||
          completedStatements !== statementCount
        )
          return invalid();
        phase = "postchecking";
        break;
      case "postcheck-complete":
        if (phase !== "postchecking") return invalid();
        phase = "completed";
        terminalOutcome = "completed";
        break;
      case "operation-failed":
        if (!inPhase(phase, ["loading-fixture", "postchecking"]))
          return invalid();
        phase = "failed";
        terminalOutcome = "failed";
        break;
      case "cancel-requested":
        if (
          cancelRequested ||
          !inPhase(phase, [
            "created",
            "provisioning",
            "target-recorded",
            "loading-fixture",
            "fixture-ready",
            "applying",
            "statement-ready",
            "postchecking",
          ])
        )
          return invalid();
        cancelRequested = true;
        phase = "cancel-pending";
        break;
      case "cancelled":
        if (phase !== "cancel-pending" || pending !== null || resourceUncertain)
          return invalid();
        phase = "cancelled";
        terminalOutcome = "cancelled";
        break;
      case "outcome-unknown":
        if (!inPhase(phase, active)) return invalid();
        phase = "unknown";
        terminalOutcome = "unknown";
        break;
      case "cleanup-started":
        if (
          target === null ||
          cleanupAttempted ||
          !inPhase(phase, ["completed", "failed", "cancelled", "unknown"])
        )
          return invalid();
        cleanupAttempted = true;
        phase = "cleaning";
        break;
      case "cleanup-complete":
        if (phase !== "cleaning") return invalid();
        phase = "cleaned";
        break;
      case "cleanup-failed":
        if (phase !== "cleaning") return invalid();
        phase = "cleanup-failed";
        break;
    }
  }
  const interrupted = inPhase(phase, active) || phase === "cleaning";
  const claimedCleanup = phase === "cleaned";
  const residual = resourceUncertain || (target !== null && !claimedCleanup);
  const recovery = resourceUncertain
    ? "DISCOVER_UNVERIFIED_RESOURCE"
    : interrupted
      ? "INSPECT_INTERRUPTED_OPERATION"
      : residual
        ? "VERIFY_OWNERSHIP_AND_REVIEW_CLEANUP"
        : claimedCleanup
          ? "VERIFY_CLEANUP_CLAIM"
          : "NO_DECLARED_RESOURCE";
  return {
    journal: {
      schemaVersion: 1 as const,
      kind: "disposable-run-journal" as const,
      runId,
      planSha256,
      statementCount,
      events,
    },
    phase,
    terminalOutcome,
    completedStatements,
    failedStatements,
    pendingStatement: pending,
    cancelRequested,
    cleanupAttempted,
    claimedCleanup,
    interrupted,
    residual,
    resourceUncertain,
    recovery,
    provenance: "external-unverified" as const,
    verdict: "BLOCKED" as const,
    executable: false as const,
    cleanupAuthorized: false as const,
    resumeAuthorized: false as const,
  };
}
