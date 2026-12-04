import {
  parseBackupTransfer,
  type BackupTransferEvidence,
} from "./m4-backup-fault.js";
import { exactRecord, sha256, boundedInteger } from "./rehearsal-contract.js";
import { runtimeRunId } from "./runtime-journal.js";
import {
  independentPhases,
  independentPolicy,
  type IndependentPhase,
} from "./independent-recovery-contract.js";
export type RecoverySide = "origin" | "destination";
export type RecoveryCleanup = "NOT_REQUIRED" | "UNKNOWN" | "CLEANED";
export type RecoveryResult = "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE";
const phases = [...independentPhases, "cleanup", "terminal"] as const;
export type IndependentCheckpoint = {
  phase: IndependentPhase | "cleanup" | "terminal";
  at: string;
  configSha256: string;
  planSha256: string | null;
  executionSha256: string | null;
  originSha256: string | null;
  destinationSha256: string | null;
  archiveSha256: string | null;
  restoreApprovalSha256?: string;
  backupTransfer?: BackupTransferEvidence;
  originSnapshotSha256: string | null;
  destinationSnapshotSha256: string | null;
  result: RecoveryResult | null;
  cancelled?: true;
  originCleanup: RecoveryCleanup | null;
  destinationCleanup: RecoveryCleanup | null;
};
const limit = 32;
function invalid(): never {
  throw new Error("INVALID_INDEPENDENT_JOURNAL");
}
function choice<T extends string>(v: unknown, allowed: readonly T[]): T {
  if (typeof v !== "string" || !allowed.includes(v as T)) return invalid();
  return v as T;
}
const nullableHash = (v: unknown) => (v === null ? null : sha256(v));
const result = (v: unknown) =>
  v === null
    ? null
    : choice(v, ["PASS", "FAIL", "BLOCKED", "INCONCLUSIVE"] as const);
const cleanup = (v: unknown) =>
  v === null
    ? null
    : choice(v, ["NOT_REQUIRED", "UNKNOWN", "CLEANED"] as const);
function utc(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)
  )
    return invalid();
  const d = new Date(v);
  if (!Number.isFinite(d.valueOf()) || d.toISOString() !== v) return invalid();
  return v;
}
export function parseIndependentEntry(v: unknown) {
  const r = exactRecord(v, [
    "schemaVersion",
    "kind",
    "runId",
    "seq",
    "previousSha256",
    "checkpoint",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "independent-recovery-checkpoint")
    return invalid();
  const c = exactRecord(r.checkpoint, [
    "phase",
    "at",
    "configSha256",
    "planSha256",
    "executionSha256",
    "originSha256",
    "destinationSha256",
    "archiveSha256",
    "originSnapshotSha256",
    "destinationSnapshotSha256",
    "result",
    "originCleanup",
    "destinationCleanup",
    ...(r.checkpoint &&
    typeof r.checkpoint === "object" &&
    Object.hasOwn(r.checkpoint, "cancelled")
      ? ["cancelled"]
      : []),
    ...(r.checkpoint &&
    typeof r.checkpoint === "object" &&
    Object.hasOwn(r.checkpoint, "restoreApprovalSha256")
      ? ["restoreApprovalSha256"]
      : []),
    ...(r.checkpoint &&
    typeof r.checkpoint === "object" &&
    Object.hasOwn(r.checkpoint, "backupTransfer")
      ? ["backupTransfer"]
      : []),
  ]);
  const phase = choice(c.phase, phases),
    outcome = result(c.result),
    a = cleanup(c.originCleanup),
    b = cleanup(c.destinationCleanup);
  if (
    phase === "terminal"
      ? outcome === null || a === null || b === null
      : outcome !== null || a !== null || b !== null
  )
    return invalid();
  if (
    Object.hasOwn(c, "cancelled") &&
    (c.cancelled !== true || phase !== "terminal" || outcome === "PASS")
  )
    return invalid();
  const checkpoint: IndependentCheckpoint = {
    ...(c.cancelled === true ? { cancelled: true as const } : {}),
    phase,
    at: utc(c.at),
    configSha256: sha256(c.configSha256),
    planSha256: nullableHash(c.planSha256),
    executionSha256: nullableHash(c.executionSha256),
    originSha256: nullableHash(c.originSha256),
    destinationSha256: nullableHash(c.destinationSha256),
    archiveSha256: nullableHash(c.archiveSha256),
    ...(Object.hasOwn(c, "restoreApprovalSha256")
      ? { restoreApprovalSha256: sha256(c.restoreApprovalSha256) }
      : {}),
    ...(Object.hasOwn(c, "backupTransfer")
      ? { backupTransfer: parseBackupTransfer(c.backupTransfer) }
      : {}),
    originSnapshotSha256: nullableHash(c.originSnapshotSha256),
    destinationSnapshotSha256: nullableHash(c.destinationSnapshotSha256),
    result: outcome,
    originCleanup: a,
    destinationCleanup: b,
  };
  return {
    schemaVersion: 1 as const,
    kind: "independent-recovery-checkpoint" as const,
    runId: runtimeRunId(r.runId),
    seq: boundedInteger(r.seq, 1, limit),
    previousSha256: nullableHash(r.previousSha256),
    checkpoint,
  };
}
export function inspectIndependentJournal(
  records: readonly { entry: unknown; sha256: string }[],
) {
  if (!records.length || records.length > limit) return invalid();
  let prior: ReturnType<typeof parseIndependentEntry> | undefined,
    previous: string | null = null,
    index = -1,
    cleaning = false,
    originAttempt = false,
    destinationAttempt = false,
    completed = false;
  const visited: IndependentCheckpoint["phase"][] = [];
  for (const row of records) {
    const e = parseIndependentEntry(row.entry),
      c = e.checkpoint,
      digest = sha256(row.sha256);
    if (e.seq !== visited.length + 1 || e.previousSha256 !== previous)
      return invalid();
    if (
      c.restoreApprovalSha256 &&
      (!c.originSnapshotSha256 ||
        !c.originSha256 ||
        !c.destinationSha256 ||
        !c.executionSha256 ||
        ![
          "dump",
          "read-archive",
          "write-archive",
          "verify-archive",
          "restore-role",
          "restore",
          "destination-snapshot",
          "compare",
          "completed",
          "cleanup",
          "terminal",
        ].includes(c.phase))
    )
      return invalid();
    if (
      c.backupTransfer &&
      (!c.restoreApprovalSha256 ||
        c.archiveSha256 !== c.backupTransfer.expectedSha256 ||
        (c.result === "PASS" && c.backupTransfer.result !== "PASS"))
    )
      return invalid();
    if (!prior) {
      if (
        c.phase !== "preflight" ||
        [
          c.planSha256,
          c.executionSha256,
          c.originSha256,
          c.destinationSha256,
          c.archiveSha256,
          c.originSnapshotSha256,
          c.destinationSnapshotSha256,
        ].some((x) => x !== null)
      )
        return invalid();
    } else {
      const p = prior.checkpoint;
      if (
        p.phase === "terminal" ||
        c.at < p.at ||
        e.runId !== prior.runId ||
        c.configSha256 !== p.configSha256 ||
        (p.restoreApprovalSha256 !== undefined &&
          p.restoreApprovalSha256 !== c.restoreApprovalSha256) ||
        (p.backupTransfer !== undefined &&
          JSON.stringify(p.backupTransfer) !== JSON.stringify(c.backupTransfer))
      )
        return invalid();
      for (const k of [
        "planSha256",
        "executionSha256",
        "originSha256",
        "destinationSha256",
        "archiveSha256",
        "originSnapshotSha256",
        "destinationSnapshotSha256",
      ] as const)
        if (p[k] !== null && p[k] !== c[k]) return invalid();
    }
    if (c.phase === "cleanup") {
      if (cleaning || (!c.originSha256 && !c.destinationSha256))
        return invalid();
      cleaning = true;
    } else if (c.phase === "terminal") {
      for (const [attempted, id, state] of [
        [originAttempt, c.originSha256, c.originCleanup],
        [destinationAttempt, c.destinationSha256, c.destinationCleanup],
      ] as const) {
        if (
          (state === "CLEANED" && (!cleaning || !id || !attempted)) ||
          (state === "NOT_REQUIRED" && attempted) ||
          (state !== "NOT_REQUIRED" && !attempted)
        )
          return invalid();
      }
      if (
        c.result === "PASS" &&
        (!completed ||
          c.originCleanup !== "CLEANED" ||
          c.destinationCleanup !== "CLEANED" ||
          !c.archiveSha256 ||
          !c.originSnapshotSha256 ||
          c.originSnapshotSha256 !== c.destinationSnapshotSha256)
      )
        return invalid();
    } else {
      if (cleaning || independentPhases[index + 1] !== c.phase)
        return invalid();
      index++;
      if (c.phase === "create-origin") {
        if (!c.planSha256) return invalid();
        originAttempt = true;
      }
      if (c.phase === "create-destination") {
        if (!c.originSha256) return invalid();
        destinationAttempt = true;
      }
      if (
        c.phase === "execute-review" &&
        (!c.originSha256 || !c.destinationSha256)
      )
        return invalid();
      if (c.phase === "start-origin" && !c.executionSha256) return invalid();
      if (c.phase === "dump" && !c.originSnapshotSha256) return invalid();
      if (c.phase === "write-archive" && !c.archiveSha256) return invalid();
      if (
        c.phase === "compare" &&
        (!c.destinationSnapshotSha256 || !c.originSnapshotSha256)
      )
        return invalid();
      if (c.phase === "completed") {
        if (c.originSnapshotSha256 !== c.destinationSnapshotSha256)
          return invalid();
        completed = true;
      }
    }
    if (
      (c.originSha256 && !originAttempt) ||
      (c.destinationSha256 && !destinationAttempt) ||
      (c.originSha256 && c.originSha256 === c.destinationSha256)
    )
      return invalid();
    visited.push(c.phase);
    prior = e;
    previous = digest;
  }
  const c = prior!.checkpoint,
    terminal = c.phase === "terminal";
  const originResidual =
      originAttempt && (!terminal || c.originCleanup !== "CLEANED"),
    destinationResidual =
      destinationAttempt && (!terminal || c.destinationCleanup !== "CLEANED");
  return {
    kind: "independent-recovery-review" as const,
    policy: independentPolicy,
    runId: prior!.runId,
    chainSha256: previous!,
    configSha256: c.configSha256,
    entries: visited.length,
    startedAt: parseIndependentEntry(records[0]!.entry).checkpoint.at,
    lastAt: c.at,
    lastPhase: c.phase,
    originSha256: c.originSha256,
    destinationSha256: c.destinationSha256,
    executionSha256: c.executionSha256,
    planSha256: c.planSha256,
    interrupted: !terminal,
    originResidual,
    destinationResidual,
    claimedResult: c.result ?? "INCONCLUSIVE",
    ...(c.cancelled ? { cancelled: true as const } : {}),
    archiveSha256: c.archiveSha256,
    ...(c.restoreApprovalSha256
      ? { restoreApprovalSha256: c.restoreApprovalSha256 }
      : {}),
    ...(c.backupTransfer ? { backupTransfer: c.backupTransfer } : {}),
    snapshotsMatch:
      c.originSnapshotSha256 !== null &&
      c.originSnapshotSha256 === c.destinationSnapshotSha256,
    originSnapshotSha256: c.originSnapshotSha256,
    destinationSnapshotSha256: c.destinationSnapshotSha256,
    verdict: "BLOCKED" as const,
    provenance: "local-unverified" as const,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
    cleanupAuthorized: false as const,
    resumeAuthorized: false as const,
  };
}
