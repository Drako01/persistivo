import type { StatementKind, GrammarReport } from "./postgres-grammar.js";
import type { Span } from "./lexical.js";

export const RULE_VERSION = "1.4.0";
export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type Rule = {
  id: string;
  severity: Severity;
  rationale: string;
  waivable: boolean;
};
export const defineRiskRule = (
  id: string,
  severity: Severity,
  rationale: string,
  waivable = true,
): Rule => ({ id, severity, rationale, waivable });
export const rules: Readonly<Partial<Record<StatementKind, readonly Rule[]>>> =
  {
    "drop-table": [
      defineRiskRule("DDL-001", "critical", "POTENTIAL_TABLE_LOSS", false),
    ],
    truncate: [
      defineRiskRule("DDL-001", "critical", "POTENTIAL_ROW_LOSS", false),
      defineRiskRule("DDL-005", "high", "LOCK_RISK"),
    ],
    "drop-column": [
      defineRiskRule("DDL-001", "critical", "POTENTIAL_COLUMN_LOSS", false),
    ],
    "add-column": [
      defineRiskRule("DDL-003", "medium", "EXISTING_ROWS_REQUIRE_REVIEW"),
    ],
    "alter-type": [
      defineRiskRule("DDL-002", "high", "CONVERSION_OR_NARROWING_UNKNOWN"),
      defineRiskRule("DDL-005", "high", "REWRITE_OR_LOCK_UNKNOWN"),
    ],
    "set-not-null": [
      defineRiskRule("DDL-003", "high", "EXISTING_NULLS_REQUIRE_VALIDATION"),
    ],
    "drop-not-null": [
      defineRiskRule("DDL-003", "medium", "NULLABILITY_CONTRACT_CHANGED"),
    ],
    "add-constraint": [
      defineRiskRule("DDL-004", "high", "EXISTING_DATA_VALIDATION_REQUIRED"),
    ],
    "drop-constraint": [
      defineRiskRule("DDL-004", "high", "INTEGRITY_CONTRACT_REMOVED"),
    ],
    "validate-constraint": [
      defineRiskRule("DDL-004", "medium", "VALIDATION_WORK_REQUIRED"),
    ],
    "create-index": [defineRiskRule("DDL-005", "high", "INDEX_LOCK_RISK")],
    "create-index-concurrently": [
      defineRiskRule("DDL-005", "medium", "CONCURRENT_INDEX_RUNTIME_UNKNOWN"),
    ],
    "drop-index": [
      defineRiskRule("DDL-005", "medium", "INDEX_REMOVAL_IMPACT_UNKNOWN"),
    ],
    "drop-index-concurrently": [
      defineRiskRule("DDL-005", "medium", "CONCURRENT_INDEX_RUNTIME_UNKNOWN"),
    ],
    reindex: [
      defineRiskRule("DDL-005", "high", "INDEX_REBUILD_RUNTIME_UNKNOWN"),
    ],
    "reindex-concurrently": [
      defineRiskRule("DDL-005", "medium", "CONCURRENT_INDEX_RUNTIME_UNKNOWN"),
    ],
    "update-unfiltered": [
      defineRiskRule("DML-001", "high", "UNFILTERED_UPDATE"),
      defineRiskRule("DML-002", "medium", "BACKFILL_COMPLETENESS_UNKNOWN"),
    ],
    "delete-unfiltered": [
      defineRiskRule("DML-001", "critical", "UNFILTERED_DELETE", false),
    ],
    "set-default": [
      defineRiskRule("DDL-003", "medium", "DEFAULT_CONTRACT_CHANGED"),
    ],
    "drop-default": [
      defineRiskRule("DDL-003", "medium", "DEFAULT_CONTRACT_REMOVED"),
    ],
    "rename-table": [
      defineRiskRule("DDL-001", "high", "TABLE_CONSUMER_COMPATIBILITY_UNKNOWN"),
    ],
    "rename-column": [
      defineRiskRule(
        "DDL-001",
        "high",
        "COLUMN_CONSUMER_COMPATIBILITY_UNKNOWN",
      ),
    ],
    "rename-constraint": [
      defineRiskRule(
        "DDL-004",
        "medium",
        "CONSTRAINT_CONSUMER_COMPATIBILITY_UNKNOWN",
      ),
    ],
    "update-null-filtered": [
      defineRiskRule("DML-002", "medium", "BACKFILL_COMPLETENESS_UNKNOWN"),
      defineRiskRule("DML-001", "high", "FILTER_SELECTIVITY_UNKNOWN"),
    ],
    "delete-null-filtered": [
      defineRiskRule(
        "DML-001",
        "high",
        "FILTERED_DELETE_IMPACT_UNKNOWN",
        false,
      ),
    ],
    unsupported: [
      defineRiskRule("SQL-UNKNOWN", "high", "GRAMMAR_INCOMPLETE", false),
    ],
  };
export type RiskConfidence =
  | "explicit-syntax"
  | "context-dependent"
  | "unknown-grammar";

// Confidence describes syntax, never the probability of production impact.
export function riskConfidence(rule: Rule): RiskConfidence {
  if (rule.id === "SQL-UNKNOWN") return "unknown-grammar";
  if (rule.severity === "critical" || rule.rationale === "UNFILTERED_UPDATE")
    return "explicit-syntax";
  return "context-dependent";
}
export type RiskScope =
  | "schema-object"
  | "rows-unfiltered"
  | "rows-filtered"
  | "transaction-boundary"
  | "unknown";

export function riskScope(kind: string): RiskScope {
  if (kind === "unsupported") return "unknown";
  if (kind === "transaction-control") return "transaction-boundary";
  if (
    kind === "truncate" ||
    kind === "update-unfiltered" ||
    kind === "delete-unfiltered"
  )
    return "rows-unfiltered";
  if (kind.startsWith("update-") || kind.startsWith("delete-"))
    return "rows-filtered";
  if (kind === "insert") return "unknown";
  return "schema-object";
}
export type Finding = Rule & {
  confidence?: RiskConfidence;
  scope?: RiskScope;
  ruleVersion: string;
  sourceHash: string;
  span: Span;
  line: number;
  column: number;
  evidence: "STATIC_RISK";
};
export function staticRisks(
  report: GrammarReport,
  sourceHash: string,
): Finding[] {
  if (!/^[a-f0-9]{64}$/.test(sourceHash)) throw new Error("INVALID_HASH");
  return report.statements.flatMap((statement) => {
    const selected = [...(rules[statement.kind] ?? [])];
    const features = statement.features ?? [];
    if (statement.kind === "add-column") {
      if (features.includes("not-null"))
        selected.splice(0, 1, ...rules["set-not-null"]!);
      if (
        features.some((f) =>
          ["primary-key", "foreign-key", "unique", "check"].includes(f),
        )
      )
        selected.push(...rules["add-constraint"]!);
    }
    if (
      (statement.kind === "create-index" ||
        statement.kind === "create-index-concurrently") &&
      features.includes("unique")
    )
      selected.push(...rules["add-constraint"]!);
    return selected.map((r) => ({
      ...r,
      confidence: riskConfidence(r),
      scope: riskScope(statement.kind),
      ruleVersion: RULE_VERSION,
      sourceHash,
      span: statement.span,
      line: statement.line,
      column: statement.column,
      evidence: "STATIC_RISK" as const,
    }));
  });
}
export function assessAnalysis(
  report: GrammarReport,
  findings: readonly Finding[],
) {
  return {
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
    critical: findings.filter((f) => f.severity === "critical").length,
    high: findings.filter((f) => f.severity === "high").length,
    incomplete:
      report.status !== "partial" ||
      report.statements.some((s) => s.kind === "unsupported"),
  };
}
