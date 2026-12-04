import {
  parseBackupTransfer,
  type BackupTransferEvidence,
} from "../../core/src/m4-backup-fault.js";
import {
  operationFailures,
  type OperationFailure,
} from "../../core/src/operation-failure.js";
import { createHash, randomBytes } from "node:crypto";
import { opendir } from "node:fs/promises";
import type { RelationalFamily } from "../../core/src/relational-plan.js";
import { readLocalJson } from "./local-file.js";
import { publishRuntimeArtifact, rootGuard } from "./runtime-journal-store.js";

const digest = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const hex = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const id = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{32}$/.test(v);
type Stage =
  | "provision"
  | "setup"
  | "up"
  | "down"
  | "forward"
  | "backup"
  | "cleanup";
export type RelationalSourceRef = { sourceSha256: string; pointer: string };
export function relationalSourceRef(
  sourceSha256: string,
  stage: "setup" | "up" | "down" | "forward",
  index: number,
  generated = 0,
): RelationalSourceRef {
  if (
    !hex(sourceSha256) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > 127 ||
    !Number.isInteger(generated) ||
    generated < 0 ||
    generated > 64
  )
    throw Error("RELATIONAL_SOURCE_REF");
  return {
    sourceSha256,
    pointer:
      stage === "setup" && index < generated
        ? "/fixture/generated/" + index
        : "/" + stage + "/" + (stage === "setup" ? index - generated : index),
  };
}
export type RelationalEvent = {
  stage: Stage;
  phase:
    | "start"
    | "target"
    | "provision-intent"
    | "provision-result"
    | "intent"
    | "observed"
    | "snapshot-before"
    | "snapshot-after"
    | "cleanup-start"
    | "cleanup-result"
    | "terminal";
  targetSha256: string | null;
  statementSha256: string | null;
  result: "OK" | "FAIL" | "UNKNOWN" | "BLOCKED" | null;
  failure?: OperationFailure;
  cancelled?: true;
  sqlState?: string;
  sourceRef?: RelationalSourceRef;
  planArtifactSha256?: string;
  expectedRejection?: string;
  observedRejection?: string;
  expectedEngineCode?: string;
  observedEngineCode?: string;
  check?: {
    id: string;
    expected: number;
    after: number;
    actual?: number | null;
    observedAt?: string;
    elapsedMs?: number;
  };
  recoveryApprovalSha256?: string;
  backupTransfer?: BackupTransferEvidence;
};
type Entry = RelationalEvent & {
  at?: string;
  schemaVersion: 1 | 2;
  runId: string;
  engine: RelationalFamily;
  planSha256: string;
  sequence: number;
  previousSha256: string | null;
};
const filename = (runId: string, sequence: number) =>
  "relational-" + runId + "-" + String(sequence).padStart(3, "0") + ".json";
const stages = [
  "provision",
  "setup",
  "up",
  "down",
  "forward",
  "backup",
  "cleanup",
];
function validate(raw: unknown): Entry {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("RELATIONAL_JOURNAL_INVALID");
  const r = raw as Record<string, unknown>;
  const keys = [
    "schemaVersion",
    "runId",
    "engine",
    "planSha256",
    "sequence",
    "previousSha256",
    "stage",
    "phase",
    "targetSha256",
    "statementSha256",
    "result",
  ];
  if (
    Object.keys(r).some(
      (k) =>
        !keys.includes(k) &&
        !(
          r.schemaVersion === 2 &&
          [
            "failure",
            "sqlState",
            "sourceRef",
            "planArtifactSha256",
            "expectedRejection",
            "observedRejection",
            "expectedEngineCode",
            "observedEngineCode",
            "check",
            "recoveryApprovalSha256",
            "backupTransfer",
            "at",
            "cancelled",
          ].includes(k)
        ),
    ) ||
    keys.some((k) => !Object.hasOwn(r, k)) ||
    (r.schemaVersion !== 1 && r.schemaVersion !== 2) ||
    !id(r.runId) ||
    !["mysql", "mariadb", "sqlite"].includes(String(r.engine)) ||
    !hex(r.planSha256) ||
    typeof r.sequence !== "number" ||
    !Number.isInteger(r.sequence) ||
    r.sequence < 1 ||
    r.sequence > 999 ||
    (r.previousSha256 !== null && !hex(r.previousSha256)) ||
    !stages.includes(String(r.stage)) ||
    ![
      "start",
      "target",
      "intent",
      "observed",
      "terminal",
      ...(r.schemaVersion === 2
        ? [
            "cleanup-start",
            "cleanup-result",
            "provision-intent",
            "provision-result",
            "snapshot-before",
            "snapshot-after",
          ]
        : []),
    ].includes(String(r.phase)) ||
    (r.targetSha256 !== null && !hex(r.targetSha256)) ||
    (r.statementSha256 !== null && !hex(r.statementSha256)) ||
    (r.result !== null &&
      !["OK", "FAIL", "UNKNOWN", "BLOCKED"].includes(String(r.result)))
  )
    throw Error("RELATIONAL_JOURNAL_INVALID");
  if (
    Object.hasOwn(r, "cancelled") &&
    (r.cancelled !== true || r.phase !== "terminal" || r.result === "OK")
  )
    throw Error("RELATIONAL_JOURNAL_CANCELLED");
  if (
    Object.hasOwn(r, "at") &&
    (typeof r.at !== "string" ||
      !Number.isFinite(Date.parse(r.at)) ||
      new Date(r.at).toISOString() !== r.at)
  )
    throw Error("RELATIONAL_JOURNAL_TIME");
  if (
    Object.hasOwn(r, "failure") &&
    (r.phase !== "observed" ||
      !["FAIL", "UNKNOWN"].includes(String(r.result)) ||
      !operationFailures.includes(r.failure as OperationFailure))
  )
    throw Error("RELATIONAL_JOURNAL_FAILURE");
  if (
    Object.hasOwn(r, "sqlState") &&
    (r.failure !== "SQL" ||
      r.result !== "FAIL" ||
      typeof r.sqlState !== "string" ||
      !/^[0-9A-Z]{5}$/.test(r.sqlState))
  )
    throw Error("RELATIONAL_JOURNAL_FAILURE");
  const validRejection = (v: unknown) =>
    r.engine === "sqlite"
      ? ["1555", "787", "1299"].includes(String(v))
      : v === "23000";
  if (
    Object.hasOwn(r, "expectedRejection") &&
    (!validRejection(r.expectedRejection) ||
      r.stage !== "setup" ||
      !["intent", "observed"].includes(String(r.phase)) ||
      r.sourceRef !== undefined)
  )
    throw Error("RELATIONAL_REJECTION_BINDING");
  if (
    Object.hasOwn(r, "observedRejection") &&
    (r.phase !== "observed" ||
      !validRejection(r.observedRejection) ||
      r.observedRejection !== r.expectedRejection ||
      r.result !== "OK")
  )
    throw Error("RELATIONAL_REJECTION_BINDING");
  if (
    r.expectedRejection !== undefined &&
    r.phase === "observed" &&
    r.result === "OK" &&
    r.observedRejection !== r.expectedRejection
  )
    throw Error("RELATIONAL_REJECTION_BINDING");
  if (
    r.expectedEngineCode !== undefined &&
    (r.engine === "sqlite" ||
      r.expectedRejection !== "23000" ||
      !["1062", "1452", "1048"].includes(String(r.expectedEngineCode)))
  )
    throw Error("RELATIONAL_REJECTION_BINDING");
  if (
    r.observedEngineCode !== undefined &&
    (r.phase !== "observed" ||
      r.result !== "OK" ||
      r.observedRejection !== "23000" ||
      r.observedEngineCode !== r.expectedEngineCode)
  )
    throw Error("RELATIONAL_REJECTION_BINDING");
  if (
    r.expectedEngineCode !== undefined &&
    r.phase === "observed" &&
    r.result === "OK" &&
    r.observedEngineCode !== r.expectedEngineCode
  )
    throw Error("RELATIONAL_REJECTION_BINDING");
  if (
    Object.hasOwn(r, "planArtifactSha256") &&
    (r.phase !== "start" || !hex(r.planArtifactSha256))
  )
    throw Error("RELATIONAL_PLAN_BINDING");
  if (Object.hasOwn(r, "sourceRef")) {
    const v = r.sourceRef as Record<string, unknown> | null;
    if (
      !v ||
      typeof v !== "object" ||
      Object.keys(v).length !== 2 ||
      !hex(v.sourceSha256) ||
      typeof v.pointer !== "string" ||
      !["intent", "observed"].includes(String(r.phase)) ||
      !["setup", "up", "down", "forward"].includes(String(r.stage)) ||
      (!new RegExp("^/" + r.stage + "/(?:0|[1-9][0-9]{0,2})$").test(
        v.pointer,
      ) &&
        !(
          r.stage === "setup" &&
          /^\/fixture\/generated\/(?:0|[1-9][0-9]?)$/.test(v.pointer)
        ))
    )
      throw Error("RELATIONAL_SOURCE_REF");
  }
  if (Object.hasOwn(r, "check")) {
    const check = r.check as Record<string, unknown> | null;
    const isObservation = r.phase === "observed";
    if (
      !check ||
      typeof check !== "object" ||
      Array.isArray(check) ||
      Object.keys(check).length !==
        (isObservation ? (Object.hasOwn(check, "observedAt") ? 6 : 4) : 3) ||
      !["id", "expected", "after"].every((key) => Object.hasOwn(check, key)) ||
      typeof check.id !== "string" ||
      !/^[a-z][a-z0-9_]{0,63}$/.test(check.id) ||
      typeof check.expected !== "number" ||
      !Number.isSafeInteger(check.expected) ||
      typeof check.after !== "number" ||
      !Number.isSafeInteger(check.after) ||
      check.after < 0 ||
      check.after > 64 ||
      !["setup", "up", "down", "forward"].includes(String(r.stage)) ||
      (r.phase !== "intent" && !isObservation) ||
      r.sourceRef !== undefined ||
      r.expectedRejection !== undefined ||
      (isObservation
        ? !Object.hasOwn(check, "actual") ||
          (Object.hasOwn(check, "observedAt") &&
            (typeof check.observedAt !== "string" ||
              !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(
                check.observedAt,
              ) ||
              !Number.isFinite(Date.parse(check.observedAt)) ||
              typeof check.elapsedMs !== "number" ||
              !Number.isSafeInteger(check.elapsedMs) ||
              check.elapsedMs < 0 ||
              check.elapsedMs > 180000)) ||
          (check.actual !== null &&
            (typeof check.actual !== "number" ||
              !Number.isSafeInteger(check.actual))) ||
          r.result !==
            (check.actual === null
              ? "UNKNOWN"
              : check.actual === check.expected
                ? "OK"
                : "FAIL")
        : Object.hasOwn(check, "actual"))
    )
      throw Error("RELATIONAL_CHECK_BINDING");
  }
  if (
    Object.hasOwn(r, "recoveryApprovalSha256") &&
    (r.stage !== "backup" ||
      !["intent", "observed"].includes(String(r.phase)) ||
      !hex(r.recoveryApprovalSha256))
  )
    throw Error("RELATIONAL_RECOVERY_APPROVAL_BINDING");
  if (Object.hasOwn(r, "backupTransfer")) {
    const t = parseBackupTransfer(r.backupTransfer);
    if (
      r.stage !== "backup" ||
      r.phase !== "observed" ||
      !r.recoveryApprovalSha256 ||
      (r.result === "OK" && t.result !== "PASS")
    )
      throw Error("M4_BACKUP_EVIDENCE_CONTRADICTION");
  }
  return raw as Entry;
}
function inspect(records: readonly { entry: Entry; sha256: string }[]) {
  let previous: string | null = null,
    target: string | null = null,
    pending: Entry | null = null,
    terminal = false,
    terminalResult: Entry["result"] = null,
    observed = 0,
    failed = 0,
    unknown = 0,
    cleanupStarted = false;
  let provisionPending: string | null = null,
    provisioned = 0,
    provisionIntents = 0,
    provisionUnknown = false;
  let cleanup: "CLEANED" | "NOT_REQUIRED" | "UNKNOWN" | null = null;
  const visited: Stage[] = [];
  let rollbackAttempted = false;
  const stageObservations: Partial<Record<Stage, number>> = {};
  const sourceTrace: {
    stage: Stage;
    statementSha256: string;
    sourceRef: RelationalSourceRef;
    result: Entry["result"];
  }[] = [];
  const rejectionProbes: {
    statementSha256: string;
    expectedCode: string;
    observedCode: string | null;
    expectedEngineCode?: string;
    observedEngineCode?: string;
    result: Entry["result"];
  }[] = [];
  const checkTrace: {
    stage: Stage;
    statementSha256: string;
    id: string;
    expected: number;
    after: number;
    actual: number | null;
    observedAt?: string;
    elapsedMs?: number;
  }[] = [];
  const checkIds = new Set<string>();
  let recoveryApprovalSha256: string | null = null;
  let backupTransfer: BackupTransferEvidence | null = null;
  const pointers = new Set<string>();
  let sourceSha256: string | undefined;
  const failures: Partial<Record<OperationFailure, number>> = {};
  const snapshotRefs: Record<
    string,
    { sha256: string; result: "OK" | "UNKNOWN" }
  > = {};
  const first = records[0]?.entry;
  const strict = first?.schemaVersion === 2;
  let lastAt: string | null = null;
  const timed = first?.at !== undefined;
  for (const [index, record] of records.entries()) {
    const at = record.entry.at;
    if ((at !== undefined) !== timed || (at && lastAt && at < lastAt))
      throw Error("RELATIONAL_JOURNAL_TIME");
    if (at) lastAt = at;
    const e = record.entry;
    if (
      terminal ||
      e.sequence !== index + 1 ||
      e.previousSha256 !== previous ||
      e.schemaVersion !== first?.schemaVersion ||
      e.runId !== first?.runId ||
      e.engine !== first?.engine ||
      e.planSha256 !== first?.planSha256
    )
      throw Error("RELATIONAL_JOURNAL_CHAIN");
    if (index === 0) {
      if (
        e.phase !== "start" ||
        e.stage !== "provision" ||
        e.targetSha256 !== null ||
        e.statementSha256 !== null ||
        e.result !== null
      )
        throw Error("RELATIONAL_JOURNAL_START");
    } else if (
      cleanupStarted &&
      e.phase !== "cleanup-result" &&
      e.phase !== "terminal"
    ) {
      throw Error("RELATIONAL_JOURNAL_AFTER_CLEANUP");
    } else if (e.phase === "provision-intent") {
      if (
        e.stage !== "provision" ||
        target ||
        provisionPending ||
        provisionUnknown ||
        !e.statementSha256 ||
        e.targetSha256 !== null ||
        e.result !== null ||
        provisioned >= 2
      )
        throw Error("RELATIONAL_JOURNAL_PROVISION");
      provisionPending = e.statementSha256;
      provisionIntents++;
    } else if (e.phase === "provision-result") {
      if (
        e.stage !== "provision" ||
        target ||
        !provisionPending ||
        e.statementSha256 !== provisionPending ||
        e.targetSha256 !== null ||
        (e.result !== "OK" && e.result !== "UNKNOWN")
      )
        throw Error("RELATIONAL_JOURNAL_PROVISION");
      provisionPending = null;
      if (e.result === "OK") provisioned++;
      else provisionUnknown = true;
    } else if (e.phase === "target") {
      if (
        target !== null ||
        pending ||
        provisionPending ||
        provisionUnknown ||
        (strict && provisioned !== (e.engine === "sqlite" ? 1 : 2)) ||
        e.stage !== "provision" ||
        !e.targetSha256 ||
        e.statementSha256 !== null ||
        e.result !== null
      )
        throw Error("RELATIONAL_JOURNAL_TARGET");
      target = e.targetSha256;
    } else if (e.phase === "snapshot-before" || e.phase === "snapshot-after") {
      const key = e.stage + ":" + e.phase;
      if (
        !target ||
        e.targetSha256 !== target ||
        pending ||
        !["setup", "up", "down", "forward"].includes(e.stage) ||
        !e.statementSha256 ||
        (e.result !== "OK" && e.result !== "UNKNOWN") ||
        Object.hasOwn(snapshotRefs, key) ||
        (e.phase === "snapshot-before" && visited.includes(e.stage)) ||
        (e.phase === "snapshot-after" &&
          (visited.at(-1) !== e.stage ||
            !snapshotRefs[e.stage + ":snapshot-before"]))
      )
        throw Error("RELATIONAL_JOURNAL_SNAPSHOT");
      snapshotRefs[key] = { sha256: e.statementSha256, result: e.result };
    } else if (e.phase === "intent") {
      if (
        !target ||
        e.targetSha256 !== target ||
        pending ||
        !e.statementSha256 ||
        e.result !== null
      )
        throw Error("RELATIONAL_JOURNAL_INTENT");
      if (strict) {
        const last = visited.at(-1);
        if (snapshotRefs[e.stage + ":snapshot-after"])
          throw Error("RELATIONAL_JOURNAL_STAGE_CLOSED");
        if (failed || unknown) {
          if (
            e.engine !== "sqlite" ||
            e.stage !== last ||
            rollbackAttempted ||
            e.statementSha256 !== digest("ROLLBACK;")
          )
            throw Error("RELATIONAL_JOURNAL_AFTER_FAILURE");
          rollbackAttempted = true;
        }
        if (e.stage !== last) {
          const next =
            last === undefined
              ? ["setup"]
              : last === "setup"
                ? ["up"]
                : last === "up"
                  ? ["down", "backup"]
                  : last === "down"
                    ? ["forward"]
                    : last === "forward"
                      ? ["backup"]
                      : [];
          if (
            !next.includes(e.stage) ||
            failed ||
            unknown ||
            (last !== undefined &&
              last !== "backup" &&
              snapshotRefs[last + ":snapshot-after"]?.result !== "OK") ||
            (e.stage !== "backup" &&
              snapshotRefs[e.stage + ":snapshot-before"]?.result !== "OK")
          )
            throw Error("RELATIONAL_JOURNAL_STAGE_ORDER");
          visited.push(e.stage);
        } else if (e.stage === "backup") {
          throw Error("RELATIONAL_JOURNAL_BACKUP_REPEAT");
        }
      }
      if (e.sourceRef) {
        if (
          (sourceSha256 && sourceSha256 !== e.sourceRef.sourceSha256) ||
          pointers.has(e.sourceRef.pointer)
        )
          throw Error("RELATIONAL_SOURCE_REF");
        sourceSha256 = e.sourceRef.sourceSha256;
        pointers.add(e.sourceRef.pointer);
      }
      if (e.check) {
        const key = e.stage + ":" + e.check.id;
        if (
          checkIds.has(key) ||
          sourceTrace.filter((t) => t.stage === e.stage).length !==
            e.check.after
        )
          throw Error("RELATIONAL_CHECK_BINDING");
        checkIds.add(key);
      }
      if (e.recoveryApprovalSha256)
        recoveryApprovalSha256 = e.recoveryApprovalSha256;
      pending = e;
    } else if (e.phase === "observed") {
      if (
        !pending ||
        e.targetSha256 !== target ||
        e.statementSha256 !== pending.statementSha256 ||
        e.stage !== pending.stage ||
        JSON.stringify(e.sourceRef) !== JSON.stringify(pending.sourceRef) ||
        e.expectedRejection !== pending.expectedRejection ||
        e.expectedEngineCode !== pending.expectedEngineCode ||
        e.recoveryApprovalSha256 !== pending.recoveryApprovalSha256 ||
        e.check?.id !== pending.check?.id ||
        e.check?.expected !== pending.check?.expected ||
        e.check?.after !== pending.check?.after ||
        e.result === null ||
        e.result === "BLOCKED"
      )
        throw Error("RELATIONAL_JOURNAL_OBSERVATION");
      observed++;
      if (e.expectedRejection)
        rejectionProbes.push({
          statementSha256: e.statementSha256!,
          expectedCode: e.expectedRejection,
          observedCode: e.observedRejection ?? null,
          ...(e.expectedEngineCode
            ? { expectedEngineCode: e.expectedEngineCode }
            : {}),
          ...(e.observedEngineCode
            ? { observedEngineCode: e.observedEngineCode }
            : {}),
          result: e.result,
        });
      if (e.sourceRef)
        sourceTrace.push({
          stage: e.stage,
          statementSha256: e.statementSha256!,
          sourceRef: e.sourceRef,
          result: e.result,
        });
      if (e.backupTransfer) backupTransfer = e.backupTransfer;
      if (e.check)
        checkTrace.push({
          stage: e.stage,
          statementSha256: e.statementSha256!,
          id: e.check.id,
          expected: e.check.expected,
          after: e.check.after,
          actual: e.check.actual ?? null,
          ...(e.check.observedAt !== undefined
            ? { observedAt: e.check.observedAt, elapsedMs: e.check.elapsedMs! }
            : {}),
        });
      stageObservations[e.stage] = (stageObservations[e.stage] ?? 0) + 1;
      if (e.failure) failures[e.failure] = (failures[e.failure] ?? 0) + 1;
      if (e.result === "FAIL") failed++;
      if (e.result === "UNKNOWN") unknown++;
      pending = null;
    } else if (e.phase === "cleanup-start") {
      if (
        cleanupStarted ||
        e.stage !== "cleanup" ||
        e.targetSha256 !== target ||
        e.statementSha256 !== null ||
        e.result !== null
      )
        throw Error("RELATIONAL_JOURNAL_CLEANUP");
      cleanupStarted = true;
    } else if (e.phase === "cleanup-result") {
      if (
        !cleanupStarted ||
        cleanup !== null ||
        e.stage !== "cleanup" ||
        e.targetSha256 !== target ||
        e.statementSha256 !== null ||
        !["OK", "UNKNOWN", "BLOCKED"].includes(String(e.result))
      )
        throw Error("RELATIONAL_JOURNAL_CLEANUP");
      cleanup =
        e.result === "OK"
          ? "CLEANED"
          : e.result === "BLOCKED"
            ? "NOT_REQUIRED"
            : "UNKNOWN";
      if (
        (target || provisioned || provisionPending || provisionUnknown) &&
        cleanup === "NOT_REQUIRED"
      )
        throw Error("RELATIONAL_JOURNAL_CLEANUP");
    } else if (e.phase === "terminal") {
      if (
        e.stage !== "cleanup" ||
        e.targetSha256 !== target ||
        e.statementSha256 !== null ||
        e.result === null ||
        (strict && cleanup === null) ||
        (e.result === "OK" &&
          (pending ||
            failed ||
            unknown ||
            provisionPending ||
            provisionUnknown ||
            !target ||
            (strict &&
              (cleanup !== "CLEANED" ||
                visited.at(-1) !== "backup" ||
                stageObservations.backup !== 1 ||
                visited
                  .filter((stage) => stage !== "backup")
                  .some(
                    (stage) =>
                      snapshotRefs[stage + ":snapshot-before"]?.result !==
                        "OK" ||
                      snapshotRefs[stage + ":snapshot-after"]?.result !== "OK",
                  )))))
      )
        throw Error("RELATIONAL_JOURNAL_TERMINAL");
      terminal = true;
      terminalResult = e.result;
    } else throw Error("RELATIONAL_JOURNAL_TRANSITION");
    previous = record.sha256;
  }
  const residual = strict
    ? cleanup !== "CLEANED" && cleanup !== "NOT_REQUIRED"
    : terminalResult !== "OK";
  const lifecycle =
    residual && cleanupStarted
      ? "CLEANUP_PENDING"
      : pending ||
          provisionPending ||
          provisionUnknown ||
          unknown ||
          terminalResult === "UNKNOWN"
        ? "UNKNOWN"
        : !terminal
          ? "INTERRUPTED"
          : residual
            ? "CLEANUP_PENDING"
            : "COMPLETED";
  return {
    ...(timed ? { startedAt: first!.at!, lastAt: lastAt! } : {}),
    schemaVersion: first?.schemaVersion ?? null,
    runId: first?.runId ?? null,
    engine: first?.engine ?? null,
    planSha256: first?.planSha256 ?? null,
    planArtifactSha256: first?.planArtifactSha256 ?? null,
    records: records.length,
    observed,
    failed,
    unknown,
    pending: pending !== null || provisionPending !== null,
    provisioned,
    provisionIntents,
    provisionUnknown,
    terminal,
    terminalResult,
    ...(records.at(-1)?.entry.cancelled || failures.CANCELLED
      ? { cancelled: true as const }
      : {}),
    cleanup,
    residual,
    lifecycle,
    stageObservations,
    sourceTrace,
    checkTrace,
    recoveryApprovalSha256,
    backupTransfer,
    rejectionProbes,
    failures,
    snapshotRefs,
    targetSha256: target,
    chainSha256: previous,
    provenance: "local-unverified" as const,
    resumeAllowed: false as const,
    cleanupAuthority: false as const,
    release: "INCONCLUSIVE" as const,
  };
}
export async function createRelationalJournal(
  root: string,
  engine: RelationalFamily,
  planSha256: string,
) {
  const guard = await rootGuard(root),
    runId = randomBytes(16).toString("hex");
  const records: { entry: Entry; sha256: string }[] = [];
  let writing = false,
    broken = false;
  return {
    runId,
    append: async (event: RelationalEvent) => {
      if (writing || broken) throw Error("RELATIONAL_JOURNAL_BLOCKED");
      writing = true;
      try {
        const entry = validate({
          schemaVersion: 2,
          runId,
          engine,
          planSha256,
          sequence: records.length + 1,
          previousSha256: records.at(-1)?.sha256 ?? null,
          ...event,
          at: new Date().toISOString(),
        });
        const bytes = JSON.stringify(entry) + "\n",
          sha256 = digest(bytes);
        inspect([...records, { entry, sha256 }]);
        await guard.verify();
        await publishRuntimeArtifact(
          guard.selected,
          filename(runId, entry.sequence),
          bytes,
        );
        await guard.verify();
        records.push({ entry, sha256 });
      } catch (e) {
        broken = true;
        throw e;
      } finally {
        writing = false;
      }
    },
  };
}
export async function reviewRelationalJournal(root: string, runId: string) {
  if (!id(runId)) throw Error("RELATIONAL_JOURNAL_ID");
  const guard = await rootGuard(root),
    names: string[] = [];
  let seen = 0;
  for await (const item of await opendir(guard.selected)) {
    if (++seen > 10000) throw Error("RELATIONAL_JOURNAL_LIMIT");
    if (!item.name.startsWith("relational-" + runId + "-")) continue;
    if (!item.isFile() || item.isSymbolicLink())
      throw Error("RELATIONAL_JOURNAL_INVALID");
    names.push(item.name);
    if (names.length > 999) throw Error("RELATIONAL_JOURNAL_LIMIT");
  }
  if (!names.length) throw Error("RELATIONAL_JOURNAL_MISSING");
  names.sort();
  const records = [];
  for (const [index, file] of names.entries()) {
    if (file !== filename(runId, index + 1))
      throw Error("RELATIONAL_JOURNAL_GAP");
    await guard.verify();
    const raw = await readLocalJson(guard.selected, file, 8192);
    const entry = validate(raw.value);
    if (entry.runId !== runId) throw Error("RELATIONAL_JOURNAL_ID");
    records.push({ entry, sha256: digest(raw.bytes) });
  }
  await guard.verify();
  return inspect(records);
}
