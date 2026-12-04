import { attachCleanupReview } from "./cleanup-review-projection.js";
import { reconcileRelationalPlan } from "./relational-plan-evidence.js";
import { reviewRehearsalSnapshots } from "./rehearsal-snapshot.js";
import { createHash } from "node:crypto";
import { opendir } from "node:fs/promises";
import { readLocalJson } from "./local-file.js";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { reviewRelationalJournal } from "./relational-journal.js";
import type { rehearseSqlite } from "./sqlite-runtime.js";
import type { rehearseServer } from "./server-runtime.js";
type Report =
  | Awaited<ReturnType<typeof rehearseSqlite>>
  | Awaited<ReturnType<typeof rehearseServer>>;
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const sha = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const outcomes = [
  "PASS",
  "FAIL",
  "BLOCKED",
  "INCONCLUSIVE",
  "UNSUPPORTED",
  "NOT RUN",
] as const;
type Outcome = (typeof outcomes)[number];
const runId = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{32}$/.test(v);
type Stage = {
  stage: "setup" | "up" | "down" | "forward";
  result: Outcome;
  rollbackVerified: boolean;
  schemaSha256: string | null;
  dataSha256: string | null;
  acknowledged: number | null;
  implicitCommits: number | null;
  groupRollbacks: number | null;
  partialEffects: boolean;
  elapsedMs: number;
  lockSamples: number[];
  checks: {
    id: string;
    expected: number;
    actual: number | null;
    result: "PASS" | "FAIL" | "INCONCLUSIVE";
  }[];
};
type Evidence = {
  schemaVersion: 1;
  kind: "relational-evidence";
  runId: string;
  engine: "mysql" | "mariadb" | "sqlite";
  version: string;
  sourceSha256: string;
  targetSha256: string | null;
  backupSha256: string | null;
  image: string | null;
  planSha256: string;
  executionSha256: string | null;
  chainSha256: string;
  stages: Stage[];
  result: Outcome;
  cleanup: "CLEANED" | "NOT_REQUIRED" | "UNKNOWN";
  backupVerified: boolean;
  release: "INCONCLUSIVE";
};
function record(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("RELATIONAL_EVIDENCE_SHAPE");
  return v as Record<string, unknown>;
}
function keys(r: Record<string, unknown>, names: string[]) {
  if (
    Object.keys(r).length !== names.length ||
    names.some((k) => !Object.hasOwn(r, k))
  )
    throw Error("RELATIONAL_EVIDENCE_SHAPE");
}
function parse(input: unknown): Evidence {
  const r = record(input);
  keys(r, [
    "schemaVersion",
    "kind",
    "runId",
    "engine",
    "version",
    "sourceSha256",
    "targetSha256",
    "backupSha256",
    "image",
    "planSha256",
    "executionSha256",
    "chainSha256",
    "stages",
    "result",
    "cleanup",
    "backupVerified",
    "release",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "relational-evidence" ||
    !runId(r.runId) ||
    !["mysql", "mariadb", "sqlite"].includes(String(r.engine)) ||
    typeof r.version !== "string" ||
    !/^\d{1,2}\.\d{1,3}\.\d{1,3}$/.test(r.version) ||
    !sha(r.sourceSha256) ||
    (r.targetSha256 !== null && !sha(r.targetSha256)) ||
    (r.backupSha256 !== null && !sha(r.backupSha256)) ||
    (r.engine === "sqlite"
      ? r.image !== null
      : typeof r.image !== "string" ||
        !new RegExp(
          "^docker\\.io/library/" + r.engine + "@sha256:[a-f0-9]{64}$",
        ).test(r.image)) ||
    !sha(r.planSha256) ||
    !sha(r.chainSha256) ||
    (r.executionSha256 !== null && !sha(r.executionSha256)) ||
    !Array.isArray(r.stages) ||
    r.stages.length > 4 ||
    !outcomes.includes(r.result as Outcome) ||
    !["CLEANED", "NOT_REQUIRED", "UNKNOWN"].includes(String(r.cleanup)) ||
    typeof r.backupVerified !== "boolean" ||
    r.release !== "INCONCLUSIVE"
  )
    throw Error("RELATIONAL_EVIDENCE_SHAPE");
  const stages = r.stages.map((value, i) => {
    const s = record(value);
    keys(s, [
      "stage",
      "result",
      "rollbackVerified",
      "schemaSha256",
      "dataSha256",
      "acknowledged",
      "implicitCommits",
      "groupRollbacks",
      "partialEffects",
      "elapsedMs",
      "lockSamples",
      "checks",
    ]);
    if (
      s.stage !== ["setup", "up", "down", "forward"][i] ||
      !outcomes.includes(s.result as Outcome) ||
      typeof s.rollbackVerified !== "boolean" ||
      (s.schemaSha256 !== null && !sha(s.schemaSha256)) ||
      (s.dataSha256 !== null && !sha(s.dataSha256)) ||
      [s.acknowledged, s.implicitCommits, s.groupRollbacks].some(
        (v) =>
          v !== null &&
          (typeof v !== "number" ||
            !Number.isSafeInteger(v) ||
            v < 0 ||
            v > 256),
      )
    )
      throw Error("RELATIONAL_EVIDENCE_STAGE");
    if (
      typeof s.partialEffects !== "boolean" ||
      typeof s.elapsedMs !== "number" ||
      !Number.isSafeInteger(s.elapsedMs) ||
      s.elapsedMs < 0 ||
      s.elapsedMs > 600000 ||
      !Array.isArray(s.lockSamples) ||
      s.lockSamples.length > 32 ||
      s.lockSamples.some(
        (v) => typeof v !== "number" || !Number.isSafeInteger(v) || v < 0,
      ) ||
      !Array.isArray(s.checks) ||
      s.checks.length > 32
    )
      throw Error("RELATIONAL_EVIDENCE_METRIC");
    for (const value of s.checks) {
      const c = record(value);
      keys(c, ["id", "expected", "actual", "result"]);
      if (
        typeof c.id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(c.id) ||
        typeof c.expected !== "number" ||
        !Number.isSafeInteger(c.expected) ||
        (c.actual !== null &&
          (typeof c.actual !== "number" || !Number.isSafeInteger(c.actual))) ||
        c.result !==
          (c.actual === null
            ? "INCONCLUSIVE"
            : c.actual === c.expected
              ? "PASS"
              : "FAIL")
      )
        throw Error("RELATIONAL_EVIDENCE_CHECK");
    }
    if (
      s.result === "PASS" &&
      (s.partialEffects || s.checks.some((c) => c.result !== "PASS"))
    )
      throw Error("RELATIONAL_EVIDENCE_CONTRADICTION");
    if (
      (s.result === "PASS" && (!s.schemaSha256 || !s.dataSha256)) ||
      (s.rollbackVerified && s.result === "PASS")
    )
      throw Error("RELATIONAL_EVIDENCE_CONTRADICTION");
    return s as Stage;
  });
  if (
    r.result === "PASS" &&
    ((stages.length !== 2 && stages.length !== 4) ||
      stages.some((s) => s.result !== "PASS") ||
      !r.backupVerified ||
      !r.backupSha256 ||
      !r.targetSha256 ||
      r.cleanup !== "CLEANED" ||
      !r.executionSha256)
  )
    throw Error("RELATIONAL_EVIDENCE_CONTRADICTION");
  return { ...r, stages } as Evidence;
}
function terminalResult(result: Outcome) {
  return result === "PASS"
    ? "OK"
    : result === "FAIL"
      ? "FAIL"
      : result === "BLOCKED"
        ? "BLOCKED"
        : "UNKNOWN";
}
export async function persistRelationalEvidence(root: string, report: Report) {
  const journal = await reviewRelationalJournal(root, report.runId);
  if (
    !journal.terminal ||
    !journal.chainSha256 ||
    journal.pending ||
    !report.journalPersisted ||
    journal.planSha256 !== report.planSha256 ||
    journal.engine !== report.engine ||
    journal.targetSha256 !== report.targetSha256 ||
    journal.terminalResult !== terminalResult(report.result) ||
    (journal.schemaVersion === 2 && journal.cleanup !== report.cleanup)
  )
    throw Error("RELATIONAL_EVIDENCE_UNBOUND");
  const snapshots = await reviewRehearsalSnapshots(root, journal);
  const evidence = parse({
    schemaVersion: 1,
    kind: "relational-evidence",
    runId: report.runId,
    engine: report.engine,
    version: report.version,
    sourceSha256: report.sourceSha256,
    targetSha256: report.targetSha256,
    backupSha256: report.backupSha256,
    image: "image" in report ? report.image : null,
    planSha256: report.planSha256,
    executionSha256: report.executionSha256,
    chainSha256: journal.chainSha256,
    stages: report.stages.map((s) => ({
      stage: s.stage,
      result: s.result,
      rollbackVerified: s.rollbackVerified,
      schemaSha256: s.snapshot?.schemaSha256 ?? null,
      dataSha256: s.snapshot?.dataSha256 ?? null,
      acknowledged: "acknowledged" in s ? s.acknowledged : null,
      implicitCommits: "implicitCommits" in s ? s.implicitCommits : null,
      groupRollbacks: "groupRollbacks" in s ? s.groupRollbacks : null,
      partialEffects: s.partialEffects,
      elapsedMs: s.elapsedMs,
      lockSamples: "lockSamples" in s ? s.lockSamples : [],
      checks: s.checks,
    })),
    result: report.result,
    cleanup: report.cleanup,
    backupVerified: report.backupVerified,
    release: "INCONCLUSIVE",
  });
  assertSnapshotBinding(evidence, snapshots, journal.schemaVersion);
  await reconcileRelationalPlan(root, journal, evidence);
  await publishRuntimeArtifact(
    root,
    "relational-evidence-" + report.runId + ".json",
    JSON.stringify(evidence) + "\n",
  );
  return evidence;
}
export async function readRelationalEvidence(root: string, id: string) {
  if (!runId(id)) throw Error("RELATIONAL_EVIDENCE_ID");
  const evidence = parse(
      (await readLocalJson(root, "relational-evidence-" + id + ".json", 65536))
        .value,
    ),
    journal = await reviewRelationalJournal(root, id);
  const bound =
    evidence.runId === id &&
    evidence.planSha256 === journal.planSha256 &&
    evidence.engine === journal.engine &&
    evidence.targetSha256 === journal.targetSha256 &&
    evidence.chainSha256 === journal.chainSha256 &&
    journal.terminal &&
    !journal.pending &&
    (journal.schemaVersion !== 2 || journal.cleanup === evidence.cleanup);
  const terminal = terminalResult(evidence.result);
  if (!bound || terminal !== journal.terminalResult)
    throw Error("RELATIONAL_EVIDENCE_UNBOUND");
  const rehearsalSnapshots = await reviewRehearsalSnapshots(root, journal);
  assertSnapshotBinding(evidence, rehearsalSnapshots, journal.schemaVersion);
  const planBinding = await reconcileRelationalPlan(root, journal, evidence);
  if (
    journal.backupTransfer &&
    (journal.backupTransfer.expectedSha256 !== evidence.backupSha256 ||
      (evidence.backupVerified && journal.backupTransfer.result !== "PASS"))
  )
    throw Error("M4_BACKUP_EVIDENCE_CONTRADICTION");
  if (
    journal.recoveryApprovalSha256 &&
    evidence.result === "PASS" &&
    !journal.backupTransfer
  )
    throw Error("M4_BACKUP_EVIDENCE_MISSING");
  const recovery = await attachCleanupReview(root, journal);
  return {
    evidence,
    rehearsalSnapshots,
    planBinding,
    cleanupAttempts: recovery.cleanupAttempts,
    cleanupReviewStatus: recovery.cleanupReviewStatus,
    sourceTrace: journal.sourceTrace,
    checkTrace: journal.checkTrace,
    recoveryApprovalSha256: journal.recoveryApprovalSha256,
    backupTransfer: journal.backupTransfer,
    rejectionProbes: journal.rejectionProbes,
    sha256: hash(evidence),
    provenance: "local-unverified" as const,
    release: "INCONCLUSIVE" as const,
  };
}
export async function relationalHistory(root: string) {
  const guard = await rootGuard(root),
    ids = new Set<string>();
  let count = 0;
  for await (const item of await opendir(guard.selected)) {
    if (++count > 10000) throw Error("RELATIONAL_HISTORY_LIMIT");
    const m = /^relational-([a-f0-9]{32})-\d{3}\.json$/.exec(item.name);
    if (m) {
      if (!item.isFile() || item.isSymbolicLink())
        throw Error("RELATIONAL_HISTORY_UNSAFE");
      ids.add(m[1]!);
    }
    if (ids.size > 100) throw Error("RELATIONAL_HISTORY_LIMIT");
  }
  const runs = [];
  for (const id of [...ids].sort()) {
    try {
      const journal = await reviewRelationalJournal(root, id);
      let evidence = false;
      try {
        await readRelationalEvidence(root, id);
        evidence = true;
      } catch {}
      const recovery = await attachCleanupReview(root, journal);
      runs.push({
        id,
        engine: journal.engine,
        terminal: journal.terminal,
        pending: journal.pending,
        result: journal.terminalResult,
        evidence,
        residual: journal.residual,
        lifecycle: journal.lifecycle,
        cleanupAttempts: recovery.cleanupAttempts,
        cleanupReviewStatus: recovery.cleanupReviewStatus,
      });
    } catch {
      runs.push({
        id,
        engine: null,
        terminal: false,
        pending: true,
        result: null,
        evidence: false,
        residual: true,
        lifecycle: "UNKNOWN" as const,
        cleanupAttempts: null,
        cleanupReviewStatus: "CORRUPT" as const,
      });
    }
  }
  await guard.verify();
  return { runs, release: "INCONCLUSIVE" as const };
}
export function formatRelationalEvidence(
  value: Awaited<ReturnType<typeof readRelationalEvidence>>,
  format: "json" | "markdown" | "junit",
) {
  const e = value.evidence;
  if (format === "json") return JSON.stringify(value, null, 2) + "\n";
  if (format === "markdown")
    return (
      "# Relational rehearsal\n\nEngine: " +
      e.engine +
      " " +
      e.version +
      "\n\nRun: " +
      e.runId +
      "\n\nClaimed outcome: " +
      e.result +
      "\n\nRelease: INCONCLUSIVE (local evidence unverified)\n\n| Stage | Claimed result |\n| --- | --- |\n" +
      e.stages.map((s) => "| " + s.stage + " | " + s.result + " |").join("\n") +
      "\n"
    );
  // Imported local claims never create green release checks.
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="relational-local-evidence" tests="1" skipped="1"><testcase name="' +
    e.engine +
    "-" +
    e.runId +
    '"><skipped message="Local evidence unverified; claimed ' +
    e.result +
    '"/></testcase></testsuite>\n'
  );
}
export async function relationalGate(root: string, id: string) {
  const { evidence } = await readRelationalEvidence(root, id);
  return {
    engine: evidence.engine,
    version: evidence.version,
    runId: id,
    claimedResult: evidence.result,
    result: evidence.result === "FAIL" ? "FAIL" : "INCONCLUSIVE",
    reason: "INDEPENDENT_QUALIFICATION_REQUIRED",
    release: "INCONCLUSIVE" as const,
  };
}

export async function compareRelationalEvidence(
  root: string,
  leftId: string,
  rightId: string,
) {
  const left = await readRelationalEvidence(root, leftId),
    right = await readRelationalEvidence(root, rightId),
    a = left.evidence,
    b = right.evidence;
  const compatible =
    a.engine === b.engine &&
    a.version === b.version &&
    a.planSha256 === b.planSha256;
  if (!compatible)
    return {
      compatible: false,
      reason: "ENGINE_VERSION_OR_PLAN_MISMATCH",
      result: "INCONCLUSIVE",
      release: "INCONCLUSIVE",
    };
  const stages = a.stages.map((x, i) => {
    const y = b.stages[i];
    return {
      stage: x.stage,
      comparable:
        !!y &&
        y.stage === x.stage &&
        x.schemaSha256 !== null &&
        x.dataSha256 !== null &&
        y.schemaSha256 !== null &&
        y.dataSha256 !== null,
      schemaEqual:
        y && x.schemaSha256 !== null && y.schemaSha256 !== null
          ? x.schemaSha256 === y.schemaSha256
          : null,
      dataEqual:
        y && x.dataSha256 !== null && y.dataSha256 !== null
          ? x.dataSha256 === y.dataSha256
          : null,
      leftResult: x.result,
      rightResult: y?.result ?? "NOT RUN",
    };
  });
  return {
    compatible: true,
    leftSha256: left.sha256,
    rightSha256: right.sha256,
    stages,
    complete:
      a.stages.length === b.stages.length && stages.every((s) => s.comparable),
    result: "INCONCLUSIVE",
    release: "INCONCLUSIVE",
    provenance: "local-unverified",
  };
}

function assertSnapshotBinding(
  evidence: Evidence,
  snapshots: Awaited<ReturnType<typeof reviewRehearsalSnapshots>>,
  schemaVersion: number | null,
) {
  if (schemaVersion !== 2) return;
  let previous: (typeof snapshots)[number] | undefined;
  for (const stage of evidence.stages) {
    const snapshot = snapshots.find((item) => item.stage === stage.stage);
    if (
      previous?.after &&
      snapshot?.before &&
      (previous.after.schemaSha256 !== snapshot.before.schemaSha256 ||
        previous.after.dataSha256 !== snapshot.before.dataSha256)
    )
      throw Error("REHEARSAL_SNAPSHOT_DISCONTINUITY");
    previous = snapshot;
    if (
      (snapshot?.after?.schemaSha256 ?? null) !== stage.schemaSha256 ||
      (snapshot?.after?.dataSha256 ?? null) !== stage.dataSha256 ||
      (snapshot?.after &&
        snapshot.after.catalog.version !== evidence.version) ||
      (stage.result === "PASS" && snapshot?.completeness !== "SUPPORTED_SUBSET")
    )
      throw Error("REHEARSAL_SNAPSHOT_UNBOUND");
  }
}
