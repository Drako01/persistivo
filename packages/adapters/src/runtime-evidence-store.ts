import { attachCleanupReview } from "./cleanup-review-projection.js";
import { opendir } from "node:fs/promises";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import {
  parseRuntimeEvidence,
  reconcileRuntimeEvidence,
  compareRuntimeEvidence,
} from "../../core/src/runtime-evidence.js";
import {
  readRuntimeJournal,
  publishRuntimeArtifact,
  rootGuard,
} from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import type { qualifyRuntime } from "./runtime-qualification.js";

const name = (id: string) => "runtime-evidence-" + runtimeRunId(id) + ".json";
export async function persistRuntimeEvidence(
  root: string,
  runId: string,
  report: Awaited<ReturnType<typeof qualifyRuntime>>,
) {
  if (!report.journalPersisted) throw new Error("JOURNAL_NOT_PERSISTED");
  const journal = await readRuntimeJournal(root, runId);
  const e = parseRuntimeEvidence({
    schemaVersion: 1,
    kind: "runtime-evidence",
    runId,
    policyVersion: report.policyVersion,
    backupScope: report.backupScope,
    chainSha256: journal.chainSha256,
    configSha256: report.configSha256,
    planSha256: report.planSha256 || null,
    executionSha256: report.executionSha256 || null,
    result: report.result,
    cleanup: report.cleanup,
    cancelled: report.cancelled,
    elapsedMs: report.elapsedMs,
    checks: report.checks.map((c) => ({ id: c.id, result: c.result })),
  });
  reconcileRuntimeEvidence(e, journal);
  const bytes = JSON.stringify(e) + "\n",
    evidenceSha256 = await publishRuntimeArtifact(root, name(runId), bytes);
  return { evidenceSha256, chainSha256: e.chainSha256 };
}
export async function readRuntimeEvidence(root: string, runId: string) {
  const { selected, verify } = await rootGuard(root),
    raw = await readLocalJson(selected, name(runId), 65536);
  const journal = await readRuntimeJournal(selected, runId);
  const report = reconcileRuntimeEvidence(raw.value, journal);
  await verify();
  return { ...report, evidenceSha256: hash(raw.bytes) };
}
export async function compareRuntimeRuns(
  root: string,
  before: string,
  after: string,
) {
  return compareRuntimeEvidence(
    await readRuntimeEvidence(root, before),
    await readRuntimeEvidence(root, after),
  );
}
export async function runtimeHistory(root: string) {
  const { selected, verify } = await rootGuard(root),
    ids = new Set<string>(),
    evidenceIds = new Set<string>(),
    invalidIds = new Set<string>();
  let entries = 0;
  for await (const entry of await opendir(selected)) {
    if (++entries > 10000) throw new Error("RUNTIME_HISTORY_ROOT_LIMIT");
    const checkpoint = /^runtime-([a-f0-9]{32})-\d{3}\.json$/.exec(entry.name),
      evidence = /^runtime-evidence-([a-f0-9]{32})\.json$/.exec(entry.name);
    const id = checkpoint?.[1] ?? evidence?.[1];
    if (!id) continue;
    ids.add(id);
    if (ids.size > 100) throw new Error("RUNTIME_HISTORY_LIMIT");
    if (evidence) evidenceIds.add(id);
    if (!entry.isFile() || entry.isSymbolicLink()) invalidIds.add(id);
  }
  const runs = [];
  for (const runId of [...ids].sort()) {
    await verify();
    try {
      if (invalidIds.has(runId)) throw new Error("UNSAFE_ENTRY");
      const j = await readRuntimeJournal(selected, runId);
      if (evidenceIds.has(runId)) await readRuntimeEvidence(selected, runId);
      const review = await attachCleanupReview(selected, j);
      runs.push({
        runId,
        status: j.interrupted ? "INTERRUPTED" : "TERMINAL",
        residual: j.residual,
        cleanupAttempts: review.cleanupAttempts,
        cleanupReviewStatus: review.cleanupReviewStatus,
        evidence: evidenceIds.has(runId),
        lastAt: j.lastAt,
        claimedResult: j.claimedResult,
      });
    } catch {
      runs.push({
        runId,
        status: "CORRUPT",
        residual: null,
        cleanupAttempts: null,
        cleanupReviewStatus: "CORRUPT" as const,
        evidence: false,
        lastAt: null,
        claimedResult: "INCONCLUSIVE",
      });
    }
  }
  await verify();
  runs.sort(
    (a, b) =>
      (b.lastAt ?? "").localeCompare(a.lastAt ?? "") ||
      a.runId.localeCompare(b.runId),
  );
  return {
    kind: "runtime-history" as const,
    runs,
    counts: {
      total: runs.length,
      interrupted: runs.filter((r) => r.status === "INTERRUPTED").length,
      corrupt: runs.filter((r) => r.status === "CORRUPT").length,
      residual: runs.filter((r) => r.residual === true).length,
      evidence: runs.filter((r) => r.evidence).length,
    },
    verdict: "BLOCKED" as const,
    provenance: "local-unverified" as const,
    executable: false as const,
  };
}
