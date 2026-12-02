import type {
  DialectInspection,
  DialectStatement,
} from "./relational-lexical.js";
import { RULE_VERSION, type Finding, type Rule } from "./risk-rules.js";
const rule = (
  id: string,
  severity: Rule["severity"],
  rationale: string,
  waivable = true,
): Rule => ({ id, severity, rationale, waivable });
function risks(s: DialectStatement): Rule[] {
  const out: Rule[] = [];
  const has = (name: NonNullable<DialectStatement["features"]>[number]) =>
    s.features?.includes(name) === true;
  if (s.kind === "unsupported")
    return [rule("SQL-UNKNOWN", "high", "DIALECT_GRAMMAR_INCOMPLETE", false)];
  if (
    [
      "drop-table",
      "drop-column",
      "drop-sequence",
      "truncate",
      "delete-unfiltered",
    ].includes(s.kind)
  )
    out.push(
      rule("DDL-001", "critical", "IRREVERSIBLE_DATA_OR_OBJECT_LOSS", false),
    );
  if (s.kind === "delete-filtered")
    out.push(rule("DML-001", "high", "FILTERED_DELETE_IMPACT_UNKNOWN", false));
  if (s.kind === "update-unfiltered")
    out.push(rule("DML-001", "high", "UNFILTERED_UPDATE"));
  if (s.kind.startsWith("update"))
    out.push(
      rule(
        "DML-002",
        "medium",
        has("backfill")
          ? "NULL_BACKFILL_COMPLETENESS_UNPROVEN"
          : "UPDATE_PRESERVATION_UNPROVEN",
      ),
    );
  if (s.kind === "change-column-definition" || has("type-change"))
    out.push(rule("DDL-002", "high", "TYPE_CONVERSION_OR_NARROWING_UNKNOWN"));
  if (
    s.kind === "add-column" ||
    s.kind === "alter-column" ||
    has("not-null") ||
    has("default")
  )
    out.push(
      rule(
        "DDL-003",
        has("not-null") ? "high" : "medium",
        "EXISTING_ROWS_OR_DEFAULT_CONTRACT_REQUIRE_REVIEW",
      ),
    );
  if (
    s.kind === "add-constraint-or-index" ||
    s.kind === "drop-constraint-or-index" ||
    has("primary-key") ||
    has("foreign-key") ||
    has("unique") ||
    has("check")
  )
    out.push(
      rule("DDL-004", "high", "CONSTRAINT_VALIDATION_OR_REMOVAL_UNKNOWN"),
    );
  if (
    s.kind === "create-index" ||
    s.kind === "drop-index" ||
    s.durability === "implicit-commit" ||
    has("online-ddl") ||
    has("storage-engine") ||
    has("collation") ||
    has("charset")
  )
    out.push(
      rule(
        "DDL-005",
        "high",
        s.durability === "implicit-commit"
          ? "IMPLICIT_COMMIT_AND_LOCK_RISK"
          : "ENGINE_LOCK_OR_REWRITE_UNKNOWN",
      ),
    );
  if (s.kind === "rename")
    out.push(rule("DDL-001", "high", "CONSUMER_COMPATIBILITY_UNKNOWN"));
  return out;
}
export function relationalRisks(
  report: DialectInspection,
  sourceHash: string,
): Finding[] {
  if (!/^[a-f0-9]{64}$/.test(sourceHash)) throw Error("INVALID_HASH");
  return report.statements.flatMap((s) =>
    risks(s).map((r) => ({
      ...r,
      ruleVersion: RULE_VERSION,
      sourceHash,
      span: s.span,
      line: s.line,
      column: s.column,
      evidence: "STATIC_RISK" as const,
    })),
  );
}
export type DependencyRef = {
  key: string;
  role: "defines" | "reads" | "mutates" | "drops";
  ordinal: number;
  statement: number;
};
export function reviewRelationalDependencies(refs: readonly DependencyRef[]) {
  if (refs.length > 20000) throw Error("DEPENDENCY_LIMIT");
  const definitions = new Map<string, DependencyRef[]>(),
    seen = new Map<string, DependencyRef>(),
    edges: {
      from: number;
      to: number | null;
      statement: number;
      kind: "resolved" | "forward" | "missing" | "ambiguous";
    }[] = [];
  for (const ref of refs) {
    if (
      !/^[a-f0-9]{64}$/.test(ref.key) ||
      !Number.isSafeInteger(ref.ordinal) ||
      ref.ordinal < 1 ||
      !Number.isSafeInteger(ref.statement) ||
      ref.statement < 1
    )
      throw Error("DEPENDENCY_SHAPE");
    if (ref.role === "defines") {
      const list = definitions.get(ref.key) ?? [];
      list.push(ref);
      definitions.set(ref.key, list);
    }
  }
  for (const r of refs) {
    if (r.role === "defines") {
      seen.set(r.key, r);
      continue;
    }
    const prior = seen.get(r.key),
      all = definitions.get(r.key) ?? [];
    edges.push({
      from: r.ordinal,
      to: prior?.ordinal ?? all[0]?.ordinal ?? null,
      statement: r.statement,
      kind: prior
        ? "resolved"
        : all.length === 1
          ? "forward"
          : all.length > 1
            ? "ambiguous"
            : "missing",
    });
    if (r.role === "drops") seen.delete(r.key);
  }
  return {
    edges,
    unresolved: edges.filter((e) => e.kind !== "resolved").length,
    release: "INCONCLUSIVE" as const,
  };
}
