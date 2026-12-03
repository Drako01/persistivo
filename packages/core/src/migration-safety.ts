import type { StatementKind } from "./postgres-grammar.js";
export type SafetyClass =
  | "destructive"
  | "nontransactional"
  | "validation-required"
  | "additive"
  | "unsupported";
const policy: Readonly<Record<StatementKind, SafetyClass>> = {
  "create-table": "additive",
  "add-column": "validation-required",
  "create-index": "validation-required",
  "create-index-concurrently": "nontransactional",
  "drop-index-concurrently": "nontransactional",
  reindex: "validation-required",
  "reindex-concurrently": "nontransactional",
  "drop-table": "destructive",
  truncate: "destructive",
  "drop-column": "destructive",
  "delete-unfiltered": "destructive",
  "delete-null-filtered": "destructive",
  "alter-type": "validation-required",
  "set-not-null": "validation-required",
  "drop-not-null": "validation-required",
  "add-constraint": "validation-required",
  "drop-constraint": "destructive",
  "validate-constraint": "validation-required",
  "drop-index": "validation-required",
  "update-unfiltered": "validation-required",
  "update-null-filtered": "validation-required",
  "set-default": "validation-required",
  "drop-default": "validation-required",
  "rename-table": "validation-required",
  "rename-column": "validation-required",
  "rename-constraint": "validation-required",
  unsupported: "unsupported",
};
export function migrationSafety(kind: StatementKind) {
  const category = Object.hasOwn(policy, kind) ? policy[kind] : "unsupported";
  return {
    category,
    transaction:
      "nontransactional" === category
        ? "OUTSIDE_TRANSACTION"
        : category === "unsupported"
          ? "UNKNOWN"
          : "POTENTIALLY_TRANSACTIONAL",
    requiresPreconditions: category !== "unsupported",
    requiresRecovery: category !== "additive",
    executable: false as const,
  };
}
export function safetySummary(
  sources: readonly {
    status: string;
    statements: readonly { kind: StatementKind }[];
  }[],
) {
  const counts: Record<SafetyClass, number> = {
    destructive: 0,
    nontransactional: 0,
    "validation-required": 0,
    additive: 0,
    unsupported: 0,
  };
  let unknownSources = 0;
  for (const source of sources) {
    if (source.status !== "partial") unknownSources++;
    for (const s of source.statements)
      counts[migrationSafety(s.kind).category]++;
  }
  return {
    counts,
    unknownSources,
    verdict: "BLOCKED" as const,
    executable: false as const,
  };
}
