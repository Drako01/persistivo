import type {
  DialectInspection,
  DialectStatement,
} from "./relational-lexical.js";
import {
  RULE_VERSION,
  defineRiskRule as rule,
  riskConfidence,
  riskScope,
  type Finding,
  type Rule,
} from "./risk-rules.js";
import { dependencyCycles } from "./dependency-cycles.js";

export const relationalRuleRegistry = {
  unknown: rule("SQL-UNKNOWN", "high", "DIALECT_GRAMMAR_INCOMPLETE", false),
  loss: rule("DDL-001", "critical", "IRREVERSIBLE_DATA_OR_OBJECT_LOSS", false),
  deleteAll: rule("DML-001", "critical", "UNFILTERED_DELETE", false),
  deleteFiltered: rule(
    "DML-001",
    "high",
    "FILTERED_DELETE_IMPACT_UNKNOWN",
    false,
  ),
  updateAll: rule("DML-001", "high", "UNFILTERED_UPDATE"),
  updateFiltered: rule("DML-001", "high", "FILTER_SELECTIVITY_UNKNOWN"),
  backfill: rule("DML-002", "medium", "NULL_BACKFILL_COMPLETENESS_UNPROVEN"),
  preserve: rule("DML-002", "medium", "UPDATE_PRESERVATION_UNPROVEN"),
  conversion: rule("DDL-002", "high", "TYPE_CONVERSION_OR_NARROWING_UNKNOWN"),
  nullability: rule("DDL-003", "high", "NULLABILITY_AND_EXISTING_ROWS_UNKNOWN"),
  rowsHigh: rule(
    "DDL-003",
    "high",
    "EXISTING_ROWS_OR_DEFAULT_CONTRACT_REQUIRE_REVIEW",
  ),
  rowsMedium: rule(
    "DDL-003",
    "medium",
    "EXISTING_ROWS_OR_DEFAULT_CONTRACT_REQUIRE_REVIEW",
  ),
  constraint: rule(
    "DDL-004",
    "high",
    "CONSTRAINT_VALIDATION_OR_REMOVAL_UNKNOWN",
  ),
  implicit: rule("DDL-005", "high", "IMPLICIT_COMMIT_AND_LOCK_RISK"),
  lock: rule("DDL-005", "high", "ENGINE_LOCK_OR_REWRITE_UNKNOWN"),
  rename: rule("DDL-001", "high", "CONSUMER_COMPATIBILITY_UNKNOWN"),
} as const;
function risks(s: DialectStatement): Rule[] {
  const out: Rule[] = [],
    r = relationalRuleRegistry;
  const has = (name: NonNullable<DialectStatement["features"]>[number]) =>
    s.features?.includes(name) === true;
  if (s.kind === "unsupported") return [r.unknown];
  if (
    ["drop-table", "drop-column", "drop-sequence", "truncate"].includes(s.kind)
  )
    out.push(r.loss);
  if (s.kind === "delete-unfiltered") out.push(r.deleteAll);
  if (s.kind === "delete-filtered") out.push(r.deleteFiltered);
  if (s.kind === "update-unfiltered") out.push(r.updateAll);
  if (s.kind === "update-filtered") out.push(r.updateFiltered);
  if (s.kind.startsWith("update"))
    out.push(has("backfill") ? r.backfill : r.preserve);
  if (s.kind === "change-column-definition" || has("type-change"))
    out.push(r.conversion);
  if (
    s.kind === "add-column" ||
    s.kind === "alter-column" ||
    has("not-null") ||
    has("default") ||
    has("default-change") ||
    has("nullability-change")
  )
    out.push(
      has("nullability-change")
        ? r.nullability
        : has("not-null")
          ? r.rowsHigh
          : r.rowsMedium,
    );
  if (
    s.kind === "add-constraint-or-index" ||
    s.kind === "drop-constraint-or-index" ||
    has("primary-key") ||
    has("foreign-key") ||
    has("unique") ||
    has("check") ||
    has("referential-action") ||
    has("deferred-constraint")
  )
    out.push(r.constraint);
  if (
    s.kind === "create-index" ||
    s.kind === "drop-index" ||
    s.kind === "rebuild-index" ||
    s.kind === "rebuild-table" ||
    s.kind === "alter-table-options" ||
    s.durability === "implicit-commit" ||
    has("online-ddl") ||
    has("storage-engine") ||
    has("collation") ||
    has("charset")
  )
    out.push(s.durability === "implicit-commit" ? r.implicit : r.lock);
  if (s.kind === "rename") out.push(r.rename);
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
      confidence: riskConfidence(r),
      scope: riskScope(s.kind),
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
export function reviewRelationalDependencies(
  refs: readonly DependencyRef[],
  ordinals: readonly number[] = [],
  unknownOrdinals: readonly number[] = [],
) {
  if (refs.length > 20000 || ordinals.length > 10000)
    throw Error("DEPENDENCY_LIMIT");
  if (
    [...ordinals, ...unknownOrdinals].some(
      (n) => !Number.isSafeInteger(n) || n < 0,
    ) ||
    unknownOrdinals.length > 10000
  )
    throw Error("DEPENDENCY_SHAPE");
  const seenOrdinals = new Set<number>(),
    duplicates = new Set<number>();
  for (const ordinal of ordinals) {
    if (seenOrdinals.has(ordinal)) duplicates.add(ordinal);
    seenOrdinals.add(ordinal);
  }
  const definitions = new Map<string, DependencyRef[]>(),
    consumed = new Map<string, number>(),
    active = new Map<string, DependencyRef[]>(),
    edges: {
      from: number;
      to: number | null;
      statement: number;
      kind: "resolved" | "forward" | "missing" | "ambiguous";
    }[] = [];
  for (const ref of refs) {
    if (
      !/^[a-f0-9]{64}$/.test(ref.key) ||
      !["defines", "reads", "mutates", "drops"].includes(ref.role) ||
      !Number.isSafeInteger(ref.ordinal) ||
      ref.ordinal < 0 ||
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
  const ambiguousDefinitions = new Set<number>();
  for (const r of refs) {
    const live = active.get(r.key) ?? [];
    if (r.role === "defines") {
      // Conflicting live definitions make the scope uncertain even without a
      // subsequent consumer. DROP followed by CREATE is a separate lifecycle.
      if (live.length) {
        ambiguousDefinitions.add(live[0]!.ordinal);
        ambiguousDefinitions.add(r.ordinal);
      }
      live.push(r);
      active.set(r.key, live);
      consumed.set(r.key, (consumed.get(r.key) ?? 0) + 1);
      continue;
    }
    const all = definitions.get(r.key) ?? [],
      offset = consumed.get(r.key) ?? 0,
      future = all.length - offset;
    const kind =
      live.length > 1
        ? "ambiguous"
        : live.length === 1
          ? "resolved"
          : future > 1
            ? "ambiguous"
            : future === 1
              ? "forward"
              : "missing";
    edges.push({
      from: r.ordinal,
      to:
        kind === "resolved"
          ? live[0]!.ordinal
          : kind === "forward"
            ? all[offset]!.ordinal
            : null,
      statement: r.statement,
      kind,
    });
    if (r.role === "drops" && kind === "resolved") active.delete(r.key);
  }
  const unknown = [...new Set([...unknownOrdinals, ...ambiguousDefinitions])].sort((a, b) => a - b);
  const nodes = [
    ...new Set([
      ...ordinals,
      ...unknown,
      ...refs.map((r) => r.ordinal),
    ]),
  ]
    .sort((a, b) => a - b)
    .map(String);
  const forward = new Map(nodes.map((n) => [n, [] as string[]])),
    reverse = new Map(nodes.map((n) => [n, [] as string[]]));
  for (const edge of edges) {
    if (edge.to === null || edge.from === edge.to) continue;
    const from = String(edge.from),
      to = String(edge.to);
    forward.get(to)!.push(from);
    reverse.get(from)!.push(to);
  }
  const { components } = dependencyCycles(nodes, forward, reverse);
  const cycles = components
    .map((component) => component.map(Number).sort((a, b) => a - b))
    .sort((a, b) => a[0]! - b[0]!);
  const unresolved = edges.filter((e) => e.kind !== "resolved").length;
  const pending = new Map(nodes.map((n) => [n, reverse.get(n)!.length]));
  const queue = nodes.filter((n) => pending.get(n) === 0);
  const ordered: number[] = [];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i]!;
    ordered.push(Number(node));
    for (const next of forward.get(node)!) {
      const count = pending.get(next)! - 1;
      pending.set(next, count);
      if (count === 0) queue.push(next);
    }
  }
  return {
    nodes: nodes.map(Number),
    edges,
    unresolved,
    cycles,
    unknownOrdinals: unknown,
    duplicateOrdinals: [...duplicates].sort((a, b) => a - b),
    order:
      unresolved || cycles.length || unknown.length || duplicates.size
        ? null
        : ordered,
    release: "INCONCLUSIVE" as const,
  };
}
