import { exactRecord, sha256, boundedInteger } from "./rehearsal-contract.js";
export const runtimePhases = [
  "preflight",
  "provision-approval",
  "create",
  "inspect-created",
  "execution-approval",
  "start",
  "readiness",
  "live-isolation",
  "live-budgets",
  "server-profile",
  "setup",
  "baseline",
  "rollback",
  "backfill",
  "preservation",
  "catalog-before",
  "constraint-failure",
  "catalog-after",
  "forward-recovery",
  "backup-create-db",
  "backup-dump",
  "backup-restore",
  "backup-verify",
  "completed",
  "cleanup-start",
  "terminal",
] as const;
export type RuntimePhase = (typeof runtimePhases)[number];
const normalPhases = runtimePhases.filter(
  (p) => p !== "cleanup-start" && p !== "terminal",
);
const legacyPhases = normalPhases.filter((p) => !p.startsWith("backup-"));
const results = ["PASS", "FAIL", "BLOCKED", "INCONCLUSIVE"] as const;
const cleanups = ["NOT_REQUIRED", "CLEANED", "UNKNOWN"] as const;
export type RuntimeResult = (typeof results)[number];
export type RuntimeCleanup = (typeof cleanups)[number];
export type RuntimeCheckpoint = {
  phase: RuntimePhase;
  at: string;
  configSha256: string;
  planSha256: string | null;
  executionSha256: string | null;
  targetSha256: string | null;
  result: RuntimeResult | null;
  cleanup: RuntimeCleanup | null;
  cancelled?: true;
};
export const runtimeJournalLimit = 64;
function invalid(): never {
  throw new Error("INVALID_RUNTIME_JOURNAL");
}
function choose<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T))
    return invalid();
  return value as T;
}
export function runtimeRunId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{32}$/.test(value))
    return invalid();
  return value;
}
function utc(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  )
    return invalid();
  const d = new Date(value);
  if (!Number.isFinite(d.valueOf()) || d.toISOString() !== value)
    return invalid();
  return value;
}
const nullableHash = (value: unknown) =>
  value === null ? null : sha256(value);
export function parseRuntimeCheckpoint(value: unknown): RuntimeCheckpoint {
  const r = exactRecord(value, [
    "phase",
    "at",
    "configSha256",
    "planSha256",
    "executionSha256",
    "targetSha256",
    "result",
    "cleanup",
    ...(value && typeof value === "object" && Object.hasOwn(value, "cancelled")
      ? ["cancelled"]
      : []),
  ]);
  const phase = choose(r.phase, runtimePhases);
  const result = r.result === null ? null : choose(r.result, results),
    cleanup = r.cleanup === null ? null : choose(r.cleanup, cleanups);
  if (
    phase === "terminal"
      ? result === null || cleanup === null
      : result !== null || cleanup !== null
  )
    return invalid();
  if (
    Object.hasOwn(r, "cancelled") &&
    (r.cancelled !== true || phase !== "terminal" || result === "PASS")
  )
    return invalid();
  return {
    phase,
    ...(r.cancelled === true ? { cancelled: true as const } : {}),
    at: utc(r.at),
    configSha256: sha256(r.configSha256),
    planSha256: nullableHash(r.planSha256),
    executionSha256: nullableHash(r.executionSha256),
    targetSha256: nullableHash(r.targetSha256),
    result,
    cleanup,
  };
}
export function parseRuntimeJournalEntry(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "runId",
    "seq",
    "previousSha256",
    "checkpoint",
  ]);
  if (
    (r.schemaVersion !== 1 && r.schemaVersion !== 2) ||
    r.kind !== "runtime-checkpoint"
  )
    return invalid();
  return {
    schemaVersion: r.schemaVersion,
    kind: "runtime-checkpoint" as const,
    runId: runtimeRunId(r.runId),
    seq: boundedInteger(r.seq, 1, runtimeJournalLimit),
    previousSha256: nullableHash(r.previousSha256),
    checkpoint: parseRuntimeCheckpoint(r.checkpoint),
  };
}
export type RuntimeJournalEntry = ReturnType<typeof parseRuntimeJournalEntry>;
export function inspectRuntimeJournal(
  records: readonly { entry: unknown; sha256: string }[],
) {
  if (!records.length || records.length > runtimeJournalLimit) return invalid();
  let prior: RuntimeJournalEntry | undefined,
    previous: string | null = null,
    normalIndex = -1,
    cleanupStarted = false,
    creationAttempted = false,
    completed = false;
  const checkpoints: RuntimeCheckpoint[] = [];
  for (const row of records) {
    const e = parseRuntimeJournalEntry(row.entry),
      c = e.checkpoint,
      hash = sha256(row.sha256);
    if (e.seq !== checkpoints.length + 1 || e.previousSha256 !== previous)
      return invalid();
    if (!prior) {
      if (c.phase !== "preflight") return invalid();
    } else {
      const p = prior.checkpoint;
      if (
        p.phase === "terminal" ||
        e.schemaVersion !== prior.schemaVersion ||
        e.runId !== prior.runId ||
        p.configSha256 !== c.configSha256 ||
        c.at < p.at
      )
        return invalid();
      for (const k of [
        "planSha256",
        "executionSha256",
        "targetSha256",
      ] as const)
        if (p[k] !== null && p[k] !== c[k]) return invalid();
    }
    if (c.phase === "cleanup-start") {
      if (cleanupStarted || c.targetSha256 === null || !creationAttempted)
        return invalid();
      cleanupStarted = true;
    } else if (c.phase === "terminal") {
      if (
        c.cleanup === "CLEANED" &&
        (!cleanupStarted || c.targetSha256 === null)
      )
        return invalid();
      if (c.cleanup === "NOT_REQUIRED" && creationAttempted) return invalid();
      if (c.result === "PASS" && (!completed || c.cleanup !== "CLEANED"))
        return invalid();
    } else {
      if (
        cleanupStarted ||
        (e.schemaVersion === 1 ? legacyPhases : normalPhases)[
          normalIndex + 1
        ] !== c.phase
      )
        return invalid();
      normalIndex++;
      if (c.phase === "create") {
        if (c.planSha256 === null) return invalid();
        creationAttempted = true;
      }
      if (c.phase === "inspect-created" && c.targetSha256 === null)
        return invalid();
      if (c.phase === "start" && c.executionSha256 === null) return invalid();
      if (c.phase === "completed") completed = true;
    }
    if (c.targetSha256 !== null && !creationAttempted) return invalid();
    checkpoints.push(c);
    prior = e;
    previous = hash;
  }
  const last = prior!.checkpoint,
    terminal = last.phase === "terminal";
  const residual =
    creationAttempted && (!terminal || last.cleanup !== "CLEANED");
  return {
    kind: "runtime-journal-review" as const,
    runId: prior!.runId,
    schemaVersion: prior!.schemaVersion,
    configSha256: last.configSha256,
    planSha256: last.planSha256,
    executionSha256: last.executionSha256,
    targetSha256: last.targetSha256,
    chainSha256: previous!,
    entries: checkpoints.length,
    lastPhase: last.phase,
    startedAt: checkpoints[0]!.at,
    lastAt: last.at,
    phases: checkpoints.map((c) => c.phase),
    interrupted: !terminal,
    creationAttempted,
    cleanupStarted,
    residual,
    claimedResult: last.result ?? "INCONCLUSIVE",
    ...(last.cancelled ? { cancelled: true as const } : {}),
    claimedCleanup: last.cleanup ?? "UNKNOWN",
    recovery: residual
      ? "MANUAL_OWNERSHIP_REVIEW"
      : terminal
        ? "REVIEW_TERMINAL_RECORD"
        : "REVIEW_INTERRUPTED_RUN",
    provenance: "local-unverified" as const,
    verdict: "BLOCKED" as const,
    executable: false as const,
    cleanupAuthorized: false as const,
    resumeAuthorized: false as const,
  };
}
