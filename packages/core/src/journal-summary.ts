import { inspectRunJournal } from "./run-journal.js";
import { sha256 } from "./rehearsal-contract.js";

// Explicit allowlist: neither raw events nor resource/run identities are exported.
export function summarizeJournal(
  value: unknown,
  inputSha256: string,
  normalizedSha256: string,
) {
  const r = inspectRunJournal(value);
  return {
    schemaVersion: 1 as const,
    kind: "redacted-journal-review" as const,
    inputSha256: sha256(inputSha256),
    normalizedSha256: sha256(normalizedSha256),
    planSha256: r.journal.planSha256,
    events: r.journal.events.length,
    statementCount: r.journal.statementCount,
    completedStatements: r.completedStatements,
    failedStatements: r.failedStatements,
    pendingStatement: r.pendingStatement,
    phase: r.phase,
    terminalOutcome: r.terminalOutcome,
    cancelRequested: r.cancelRequested,
    cleanupAttempted: r.cleanupAttempted,
    claimedCleanup: r.claimedCleanup,
    interrupted: r.interrupted,
    residual: r.residual,
    resourceUncertain: r.resourceUncertain,
    recovery: r.recovery,
    provenance: r.provenance,
    verdict: r.verdict,
    executable: r.executable,
    cleanupAuthorized: r.cleanupAuthorized,
    resumeAuthorized: r.resumeAuthorized,
  };
}
