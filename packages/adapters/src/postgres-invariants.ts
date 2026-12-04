import { boundServerInvariant } from "./m4-bound-query.js";
import type { CompiledCheck } from "../../core/src/relational-plan.js";
import { serverCheckMetric } from "./integrity-projection.js";
export async function observePostgresInvariants(
  checks: readonly CompiledCheck[],
  query: (sql: string) => Promise<string>,
  lockProbe?: (check: CompiledCheck) => Promise<number | null>,
) {
  const observations = [];
  for (const check of checks) {
    let actual: number | null = null;
    const observedAt = new Date().toISOString(),
      started = performance.now();
    try {
      actual = check.lockProbe
        ? ((await lockProbe?.(check)) ?? null)
        : serverCheckMetric(
            check,
            await query(boundServerInvariant(check, true)),
            "|",
          );
    } catch {}
    observations.push({
      id: check.id,
      expected: check.expected,
      actual,
      ...(check.lockProbe
        ? {
            observedAt,
            elapsedMs: Math.max(0, Math.round(performance.now() - started)),
          }
        : {}),
      result:
        actual === null
          ? ("INCONCLUSIVE" as const)
          : actual === check.expected
            ? ("PASS" as const)
            : ("FAIL" as const),
    });
  }
  return {
    observations,
    result: observations.some((c) => c.result === "FAIL")
      ? ("FAIL" as const)
      : observations.some((c) => c.result === "INCONCLUSIVE")
        ? ("INCONCLUSIVE" as const)
        : ("PASS" as const),
  };
}
