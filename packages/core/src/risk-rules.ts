import type { StatementKind, GrammarReport } from "./postgres-grammar.js";
import type { Span } from "./lexical.js";

export const RULE_VERSION = "1.2.0";
export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type Rule = {
  id: string;
  severity: Severity;
  rationale: string;
  waivable: boolean;
};
const rule = (
  id: string,
  severity: Severity,
  rationale: string,
  waivable = true,
): Rule => ({ id, severity, rationale, waivable });
export const rules: Readonly<Partial<Record<StatementKind, readonly Rule[]>>> =
  {
    "drop-table": [rule("DDL-001", "critical", "POTENTIAL_TABLE_LOSS", false)],
    truncate: [
      rule("DDL-001", "critical", "POTENTIAL_ROW_LOSS", false),
      rule("DDL-005", "high", "LOCK_RISK"),
    ],
    "drop-column": [
      rule("DDL-001", "critical", "POTENTIAL_COLUMN_LOSS", false),
    ],
    "add-column": [rule("DDL-003", "medium", "EXISTING_ROWS_REQUIRE_REVIEW")],
    "alter-type": [
      rule("DDL-002", "high", "CONVERSION_OR_NARROWING_UNKNOWN"),
      rule("DDL-005", "high", "REWRITE_OR_LOCK_UNKNOWN"),
    ],
    "set-not-null": [
      rule("DDL-003", "high", "EXISTING_NULLS_REQUIRE_VALIDATION"),
    ],
    "drop-not-null": [
      rule("DDL-003", "medium", "NULLABILITY_CONTRACT_CHANGED"),
    ],
    "add-constraint": [
      rule("DDL-004", "high", "EXISTING_DATA_VALIDATION_REQUIRED"),
    ],
    "drop-constraint": [rule("DDL-004", "high", "INTEGRITY_CONTRACT_REMOVED")],
    "validate-constraint": [
      rule("DDL-004", "medium", "VALIDATION_WORK_REQUIRED"),
    ],
    "create-index": [rule("DDL-005", "high", "INDEX_LOCK_RISK")],
    "create-index-concurrently": [
      rule("DDL-005", "medium", "CONCURRENT_INDEX_RUNTIME_UNKNOWN"),
    ],
    "drop-index": [rule("DDL-005", "medium", "INDEX_REMOVAL_IMPACT_UNKNOWN")],
    "drop-index-concurrently": [
      rule("DDL-005", "medium", "CONCURRENT_INDEX_RUNTIME_UNKNOWN"),
    ],
    reindex: [rule("DDL-005", "high", "INDEX_REBUILD_RUNTIME_UNKNOWN")],
    "reindex-concurrently": [
      rule("DDL-005", "medium", "CONCURRENT_INDEX_RUNTIME_UNKNOWN"),
    ],
    "update-unfiltered": [
      rule("DML-001", "high", "UNFILTERED_UPDATE"),
      rule("DML-002", "medium", "BACKFILL_COMPLETENESS_UNKNOWN"),
    ],
    "delete-unfiltered": [
      rule("DML-001", "critical", "UNFILTERED_DELETE", false),
    ],
    "set-default": [rule("DDL-003", "medium", "DEFAULT_CONTRACT_CHANGED")],
    "drop-default": [rule("DDL-003", "medium", "DEFAULT_CONTRACT_REMOVED")],
    "rename-table": [
      rule("DDL-001", "high", "TABLE_CONSUMER_COMPATIBILITY_UNKNOWN"),
    ],
    "rename-column": [
      rule("DDL-001", "high", "COLUMN_CONSUMER_COMPATIBILITY_UNKNOWN"),
    ],
    "rename-constraint": [
      rule("DDL-004", "medium", "CONSTRAINT_CONSUMER_COMPATIBILITY_UNKNOWN"),
    ],
    "update-null-filtered": [
      rule("DML-002", "medium", "BACKFILL_COMPLETENESS_UNKNOWN"),
      rule("DML-001", "medium", "FILTER_SELECTIVITY_UNKNOWN"),
    ],
    "delete-null-filtered": [
      rule("DML-001", "high", "FILTERED_DELETE_IMPACT_UNKNOWN", false),
    ],
    unsupported: [rule("SQL-UNKNOWN", "high", "GRAMMAR_INCOMPLETE", false)],
  };
export type Finding = Rule & {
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
  return report.statements.flatMap((statement) =>
    (rules[statement.kind] ?? []).map((r) => ({
      ...r,
      ruleVersion: RULE_VERSION,
      sourceHash,
      span: statement.span,
      line: statement.line,
      column: statement.column,
      evidence: "STATIC_RISK" as const,
    })),
  );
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
