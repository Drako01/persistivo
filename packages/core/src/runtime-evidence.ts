import { exactRecord, sha256, boundedInteger } from "./rehearsal-contract.js";
import {
  runtimeRunId,
  type RuntimeResult,
  type RuntimeCleanup,
} from "./runtime-journal.js";
import type { inspectRuntimeJournal } from "./runtime-journal.js";

export const checkIds = [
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
] as const;
export type RuntimeCheckId = (typeof checkIds)[number];
const policy = "postgres16-linux-probe-v2";
const scope = "same-owned-container-distinct-database";
function invalid(): never {
  throw new Error("INVALID_RUNTIME_EVIDENCE");
}
function choose<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T))
    return invalid();
  return value as T;
}
const optionalHash = (value: unknown) =>
  value === null ? null : sha256(value);
function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") return invalid();
  return value;
}
export type RuntimeJournalReview = ReturnType<typeof inspectRuntimeJournal>;

export function parseRuntimeEvidence(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "runId",
    "policyVersion",
    "backupScope",
    "chainSha256",
    "configSha256",
    "planSha256",
    "executionSha256",
    "result",
    "cleanup",
    "cancelled",
    "elapsedMs",
    "checks",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "runtime-evidence" ||
    r.policyVersion !== policy ||
    r.backupScope !== scope
  )
    return invalid();
  const result: RuntimeResult = choose(r.result, [
    "PASS",
    "FAIL",
    "BLOCKED",
    "INCONCLUSIVE",
  ] as const);
  const cleanup: RuntimeCleanup = choose(r.cleanup, [
    "NOT_REQUIRED",
    "CLEANED",
    "UNKNOWN",
  ] as const);
  const cancelled = boolean(r.cancelled);
  if (!Array.isArray(r.checks) || r.checks.length > checkIds.length)
    return invalid();
  const rows = r.checks;
  const checks = rows.map((raw, i) => {
    const c = exactRecord(raw, ["id", "result"]);
    if (c.id !== checkIds[i]) return invalid();
    const result = choose(c.result, ["PASS", "FAIL"] as const);
    if (result === "FAIL" && i !== rows.length - 1) return invalid();
    return { id: checkIds[i]!, result };
  });
  const failed = checks.some((c) => c.result === "FAIL");
  if (
    (result === "FAIL") !== failed ||
    (result === "PASS" &&
      (checks.length !== checkIds.length || cleanup !== "CLEANED" || cancelled))
  )
    return invalid();
  if (cleanup === "NOT_REQUIRED" && checks.length) return invalid();
  return {
    schemaVersion: 1 as const,
    kind: "runtime-evidence" as const,
    runId: runtimeRunId(r.runId),
    policyVersion: policy,
    backupScope: scope,
    chainSha256: sha256(r.chainSha256),
    configSha256: sha256(r.configSha256),
    planSha256: optionalHash(r.planSha256),
    executionSha256: optionalHash(r.executionSha256),
    result,
    cleanup,
    cancelled,
    elapsedMs: boundedInteger(r.elapsedMs, 0, 86400000),
    checks,
  };
}
export type RuntimeEvidence = ReturnType<typeof parseRuntimeEvidence>;

export function reconcileRuntimeEvidence(
  input: unknown,
  journal: RuntimeJournalReview,
) {
  const e = parseRuntimeEvidence(input);
  if (
    journal.schemaVersion !== 2 ||
    journal.interrupted ||
    journal.runId !== e.runId ||
    journal.chainSha256 !== e.chainSha256 ||
    journal.configSha256 !== e.configSha256 ||
    journal.planSha256 !== e.planSha256 ||
    journal.executionSha256 !== e.executionSha256 ||
    journal.claimedResult !== e.result ||
    journal.claimedCleanup !== e.cleanup ||
    (journal.cancelled === true && !e.cancelled)
  )
    return invalid();
  for (const check of e.checks) {
    const i = journal.phases.indexOf(check.id);
    if (i < 0) return invalid();
    // A successful check requires the next normal checkpoint to exist; intent alone is not enough.
    if (
      check.result === "PASS" &&
      (!journal.phases[i + 1] ||
        journal.phases[i + 1] === "cleanup-start" ||
        journal.phases[i + 1] === "terminal") &&
      e.result === "PASS"
    )
      return invalid();
  }
  const counts = {
    pass: e.checks.filter((c) => c.result === "PASS").length,
    fail: e.checks.filter((c) => c.result === "FAIL").length,
    notRun: checkIds.length - e.checks.length,
  };
  return {
    ...e,
    counts,
    residual: journal.residual,
    startedAt: journal.startedAt,
    lastAt: journal.lastAt,
    provenance: "local-unverified" as const,
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
export type RuntimeEvidenceReview = ReturnType<typeof reconcileRuntimeEvidence>;
export function compareRuntimeEvidence(
  before: RuntimeEvidenceReview,
  after: RuntimeEvidenceReview,
) {
  // Identical draft and policy are necessary for comparison; no attribution to source code.
  const comparable =
    before.policyVersion === after.policyVersion &&
    before.configSha256 === after.configSha256 &&
    before.backupScope === after.backupScope;
  const a = new Map(before.checks.map((c) => [c.id, c.result])),
    b = new Map(after.checks.map((c) => [c.id, c.result]));
  const checks = checkIds.map((id) => {
    const old = a.get(id),
      current = b.get(id);
    const change =
      !comparable || !old || !current
        ? "UNKNOWN"
        : old === current
          ? "UNCHANGED"
          : old === "PASS"
            ? "REGRESSION"
            : "RESOLVED";
    return {
      id,
      before: old ?? "NOT_RUN",
      after: current ?? "NOT_RUN",
      change,
    };
  });
  return {
    kind: "runtime-evidence-comparison" as const,
    comparable,
    checks,
    counts: {
      regression: checks.filter((c) => c.change === "REGRESSION").length,
      resolved: checks.filter((c) => c.change === "RESOLVED").length,
      unknown: checks.filter((c) => c.change === "UNKNOWN").length,
    },
    verdict: "BLOCKED" as const,
    provenance: "local-unverified" as const,
    executable: false as const,
  };
}
export function runtimeMarkdown(e: RuntimeEvidenceReview) {
  return [
    "# Persistivo runtime evidence (unverified)",
    "",
    "Claimed result: " + e.result + "; cleanup: " + e.cleanup,
    "Global release: INCONCLUSIVE; execution authority: BLOCKED.",
    "Scope: " + e.backupScope,
    "",
    "| Check | Claimed outcome |",
    "| --- | --- |",
    ...checkIds.map(
      (id) =>
        "| " +
        id +
        " | " +
        (e.checks.find((c) => c.id === id)?.result ?? "NOT_RUN") +
        " |",
    ),
    "",
    "Chain SHA-256: " + e.chainSha256,
    "",
    "Not independent target restore qualification. Local evidence is not authenticated.",
    "",
  ].join("\n");
}
export function runtimeJUnit(e: RuntimeEvidenceReview) {
  // All interpolations come from fixed allowlists or integers; report cannot certify release.
  const cases = checkIds.map((id) => {
    const result = e.checks.find((c) => c.id === id)?.result;
    return (
      '<testcase classname="persistivo.runtime.claim" name="' +
      id +
      '">' +
      (result === "FAIL"
        ? '<failure message="claimed failure"/>'
        : result === undefined
          ? '<skipped message="not run"/>'
          : "") +
      "</testcase>"
    );
  });
  cases.push(
    '<testcase classname="persistivo.gate" name="release"><error message="unverified local evidence; release inconclusive"/></testcase>',
  );
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="persistivo.runtime.unverified" tests="' +
    cases.length +
    '" failures="' +
    e.counts.fail +
    '" skipped="' +
    e.counts.notRun +
    '" errors="1">' +
    cases.join("") +
    "</testsuite>\n"
  );
}
