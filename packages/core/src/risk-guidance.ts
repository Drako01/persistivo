/** Manual preconditions, never executable SQL or observations. */
export const riskChecks = {
  "DDL-001": ["preservation", "recovery", "consumers"],
  "DDL-002": ["conversion", "range", "precision", "truncation"],
  "DDL-003": ["nulls", "backfill", "defaults"],
  "DDL-004": ["duplicates", "orphans", "constraint", "nulls"],
  "DDL-005": ["lock", "index", "atomicity"],
  "DML-001": ["rowScope", "preservation", "recovery"],
  "DML-002": ["backfill", "nulls", "preservation"],
  "SQL-UNKNOWN": ["manualReview"],
} as const;
export type RiskCheck = (typeof riskChecks)[keyof typeof riskChecks][number];

export function riskGuidance(id: unknown): readonly RiskCheck[] {
  return typeof id === "string" && Object.hasOwn(riskChecks, id)
    ? riskChecks[id as keyof typeof riskChecks]
    : [];
}
