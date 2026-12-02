import type { OfflineEvidence } from "./offline-evidence.js";
import { importOfflineEvidence } from "./evidence-import.js";
import {
  parseRehearsalConfig,
  rehearsalPolicyVersion,
  sha256,
} from "./rehearsal-contract.js";
import { generateSyntheticFixture } from "./synthetic-fixture.js";

export function buildRehearsalDraft(input: {
  config: unknown;
  configSha256: string;
  projectSha256: string;
  fixtureSha256: string;
  evidence: OfflineEvidence;
}) {
  const config = parseRehearsalConfig(input.config),
    evidence = importOfflineEvidence(input.evidence);
  const exactVersion = evidence.engine.version === config.engine.version;
  const blockers = [
    "RUNTIME_ADAPTER_UNQUALIFIED",
    "ISOLATION_UNVERIFIED",
    "TARGET_NOT_PROVISIONED",
    "APPROVAL_NOT_AVAILABLE",
    "PARTIAL_GRAMMAR",
  ];
  if (!exactVersion) blockers.push("ENGINE_VERSION_MISMATCH");
  if (!evidence.summary.files) blockers.push("NO_MIGRATIONS");
  if (evidence.summary.unknownFiles)
    blockers.push("UNSUPPORTED_OR_MALFORMED_SQL");
  if (evidence.summary.duplicateOrdinals) blockers.push("DUPLICATE_ORDINALS");
  if (evidence.summary.orderingGaps) blockers.push("ORDERING_GAPS");
  if (evidence.summary.severity.critical) blockers.push("CRITICAL_STATIC_RISK");
  if (!evidence.summary.statements) blockers.push("NO_STATEMENTS");
  const fixture = generateSyntheticFixture(config.fixture);
  return {
    schemaVersion: 1 as const,
    kind: "offline-rehearsal-plan" as const,
    policyVersion: rehearsalPolicyVersion,
    configSha256: sha256(input.configSha256),
    projectSha256: sha256(input.projectSha256),
    fixtureSha256: sha256(input.fixtureSha256),
    engine: config.engine,
    imageDigest: config.imageDigest,
    fixture: config.fixture,
    expected: fixture.expected,
    budgets: config.budgets,
    isolation: config.isolation,
    cleanup: config.cleanup,
    ruleVersion: evidence.ruleVersion,
    sources: evidence.sources.map((s) => ({
      sourceId: s.sourceId,
      ordinal: s.ordinal,
      sha256: s.sha256,
      bytes: s.bytes,
      statementCount: s.statementCount,
      status: s.status,
    })),
    summary: evidence.summary,
    blockers,
    targetKind: "none" as const,
    executionStatus: "NOT_RUN" as const,
    verdict: "BLOCKED" as const,
    executable: false as const,
  };
}
