import {
  RULE_VERSION,
  rules,
  type Finding,
  type Severity,
} from "./risk-rules.js";
import type { GrammarReport } from "./postgres-grammar.js";
import { declaredPostgres, limits } from "./migrations.js";

export type EvidenceInput = {
  engine: { version: string };
  migrations: readonly {
    ordinal: number;
    sha256: string;
    bytes: number;
    grammar: GrammarReport;
    findings: readonly Finding[];
  }[];
  duplicates: readonly number[];
  gaps: readonly { after: number; before: number }[];
};
export const OFFLINE_LIMITATIONS = [
  "PARTIAL_GRAMMAR",
  "DECLARED_VERSION",
  "NO_LIVE_CATALOG",
  "NO_RUNTIME_OBSERVATIONS",
  "SOURCE_NAMES_OMITTED",
] as const;
const knownRules = new Set(
  Object.values(rules).flatMap((group) =>
    group.map((r) => JSON.stringify([r.id, r.severity, r.rationale])),
  ),
);
export const knownOfflineFinding = (
  id: string,
  severity: string,
  rationale: string,
) => knownRules.has(JSON.stringify([id, severity, rationale]));
const severities: Severity[] = ["critical", "high", "medium", "low", "info"];
const integer = (n: number, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw new Error("INVALID_EVIDENCE_NUMBER");
  return n;
};
const hash = (value: string) => {
  if (!/^[a-f0-9]{64}$/.test(value)) throw new Error("INVALID_HASH");
  return value;
};

// Explicit allowlist projection: never serialize arbitrary input fields or source names.
export function buildOfflineEvidence(input: EvidenceInput) {
  const version = declaredPostgres(input.engine.version).version;
  if (input.migrations.length > limits.files) throw new Error("FILE_LIMIT");
  const severity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let totalBytes = 0,
    unknownFiles = 0,
    statements = 0,
    findings = 0;
  const sources = input.migrations.map((file, index) => {
    const sha256 = hash(file.sha256),
      bytes = integer(file.bytes, 0, limits.bytes);
    totalBytes += bytes;
    if (totalBytes > limits.bytes) throw new Error("BYTE_LIMIT");
    const status = file.grammar.status;
    if (!["partial", "unsupported", "malformed"].includes(status))
      throw new Error("INVALID_STATUS");
    if (status !== "partial") unknownFiles++;
    const statementCount = integer(file.grammar.statements.length, 0, 10000);
    statements += statementCount;
    if (statements > 10000) throw new Error("STATEMENT_LIMIT");
    const knownSpans = new Set(
      file.grammar.statements.map((s) =>
        JSON.stringify([s.span.start, s.span.end, s.line, s.column]),
      ),
    );
    const staticFindings = file.findings.map((f) => {
      if (
        f.sourceHash !== sha256 ||
        f.ruleVersion !== RULE_VERSION ||
        f.evidence !== "STATIC_RISK" ||
        !severities.includes(f.severity) ||
        !knownRules.has(JSON.stringify([f.id, f.severity, f.rationale]))
      )
        throw new Error("INVALID_FINDING");
      const start = integer(f.span.start, 0, bytes),
        end = integer(f.span.end, start + 1, bytes);
      const line = integer(f.line, 1, bytes + 1),
        column = integer(f.column, 1, bytes + 1);
      if (!knownSpans.has(JSON.stringify([start, end, line, column])))
        throw new Error("UNKNOWN_FINDING_SPAN");
      findings++;
      if (findings > 20000) throw new Error("FINDING_LIMIT");
      severity[f.severity]++;
      return {
        id: f.id,
        severity: f.severity,
        rationale: f.rationale,
        span: { start, end },
        line,
        column,
      };
    });
    return {
      sourceId: index + 1,
      ordinal: integer(file.ordinal, 0, 999999999999),
      sha256,
      bytes,
      status,
      statementCount,
      staticFindings,
    };
  });
  return {
    schemaVersion: 1 as const,
    kind: "persistivo-offline-evidence" as const,
    engine: {
      family: "postgresql" as const,
      version,
      provenance: "declared" as const,
    },
    ruleVersion: RULE_VERSION,
    targetKind: "none" as const,
    executionStatus: "NOT_RUN" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
    summary: {
      files: sources.length,
      totalBytes,
      unknownFiles,
      statements,
      findings,
      severity,
      duplicateOrdinals: integer(input.duplicates.length, 0, limits.files),
      orderingGaps: integer(input.gaps.length, 0, limits.files),
    },
    sources,
    limitations: OFFLINE_LIMITATIONS,
  };
}
export type OfflineEvidence = ReturnType<typeof buildOfflineEvidence>;
