import type { CompiledCheck } from "../../core/src/relational-plan.js";
import { serverCheckMetric } from "./integrity-projection.js";
export async function observePostgresInvariants(
  checks: readonly CompiledCheck[],
  query: (sql: string) => Promise<string>,
) {
  const observations = [];
  for (const check of checks) {
    let actual: number | null = null;
    try {
      actual = serverCheckMetric(check, await query(check.sql), "|");
    } catch {}
    observations.push({
      id: check.id, expected: check.expected, actual,
      result: actual === null ? "INCONCLUSIVE" as const : actual === check.expected ? "PASS" as const : "FAIL" as const,
    });
  }
  return {
    observations,
    result: observations.some((c) => c.result === "FAIL") ? "FAIL" as const
      : observations.some((c) => c.result === "INCONCLUSIVE") ? "INCONCLUSIVE" as const : "PASS" as const,
  };
}
