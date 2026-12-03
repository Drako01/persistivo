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

/** Review alternatives, not generated SQL or guarantees of safety. */
export const riskAlternativeChecks = {
  "DDL-001": ["expandContract", "verifiedRecovery"],
  "DDL-002": ["shadowColumn", "verifiedRecovery"],
  "DDL-003": ["stagedBackfill", "validateBeforeEnforce"],
  "DDL-004": ["validateBeforeEnforce", "stagedBackfill"],
  "DDL-005": ["reviewOnlineStrategy", "replacementIndex"],
  "DML-001": ["boundedBatches", "verifiedRecovery"],
  "DML-002": ["boundedBatches", "stagedBackfill"],
  "SQL-UNKNOWN": ["manualIsolation"],
} as const;
export type RiskAlternative =
  (typeof riskAlternativeChecks)[keyof typeof riskAlternativeChecks][number];

export function riskAlternatives(id: unknown): readonly RiskAlternative[] {
  return typeof id === "string" && Object.hasOwn(riskAlternativeChecks, id)
    ? riskAlternativeChecks[id as keyof typeof riskAlternativeChecks]
    : [];
}
