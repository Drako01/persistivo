import type {
  DialectInspection,
  DialectStatement,
} from "./relational-lexical.js";
import { RULE_VERSION, type Finding, type Rule } from "./risk-rules.js";
import { dependencyCycles } from "./dependency-cycles.js";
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
    ["drop-table", "drop-column", "drop-sequence", "truncate"].includes(s.kind)
  )
    out.push(
      rule("DDL-001", "critical", "IRREVERSIBLE_DATA_OR_OBJECT_LOSS", false),
    );
  if (s.kind === "delete-unfiltered")
    out.push(rule("DML-001", "critical", "UNFILTERED_DELETE", false));
  if (s.kind === "delete-filtered")
    out.push(rule("DML-001", "high", "FILTERED_DELETE_IMPACT_UNKNOWN", false));
  if (s.kind === "update-unfiltered")
    out.push(rule("DML-001", "high", "UNFILTERED_UPDATE"));
  if (s.kind === "update-filtered")
    out.push(rule("DML-001", "high", "FILTER_SELECTIVITY_UNKNOWN"));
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
    has("default") ||
    has("default-change") ||
    has("nullability-change")
  )
    out.push(
      rule(
        "DDL-003",
        has("not-null") || has("nullability-change") ? "high" : "medium",
        has("nullability-change")
          ? "NULLABILITY_AND_EXISTING_ROWS_UNKNOWN"
          : "EXISTING_ROWS_OR_DEFAULT_CONTRACT_REQUIRE_REVIEW",
      ),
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
    out.push(
      rule("DDL-004", "high", "CONSTRAINT_VALIDATION_OR_REMOVAL_UNKNOWN"),
    );
  if (
    s.kind === "create-index" ||
    s.kind === "drop-index" ||
    s.kind === "rebuild-index" ||
    s.kind === "rebuild-table" ||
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
  for (const r of refs) {
    const live = active.get(r.key) ?? [];
    if (r.role === "defines") {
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
  const nodes = [
    ...new Set([
      ...ordinals,
      ...unknownOrdinals,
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
    unknownOrdinals: [...new Set(unknownOrdinals)].sort((a, b) => a - b),
    duplicateOrdinals: [...duplicates].sort((a, b) => a - b),
    order:
      unresolved || cycles.length || unknownOrdinals.length || duplicates.size
        ? null
        : ordered,
    release: "INCONCLUSIVE" as const,
  };
}
