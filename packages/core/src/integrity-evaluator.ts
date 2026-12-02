import type { Assertion } from "./integrity-contract.js";
import { simulateIntegrityCase, type Dataset } from "./integrity-simulation.js";
type Check = {
  id: string;
  kind: Assertion["kind"];
  result: "PASS" | "FAIL" | "INCONCLUSIVE";
  expected: number | null;
  observed: number | null;
  reason:
    | "SYNTHETIC_COMPARISON"
    | "SIMULATION_INCOMPLETE"
    | "AMBIGUOUS_IDENTITY"
    | "EMPTY_AGGREGATE";
};
type Comparison =
  | { expected: number; observed: number }
  | { reason: "AMBIGUOUS_IDENTITY" | "EMPTY_AGGREGATE" };
function indexRows<T extends { id: number }>(rows: readonly T[]) {
  const byId = new Map<number, T>();
  for (const row of rows) {
    if (byId.has(row.id)) return undefined;
    byId.set(row.id, row);
  }
  return byId;
}
function evaluate(a: Assertion, b: Dataset, c: Dataset): Comparison {
  const orders = c.orders;
  switch (a.kind) {
    case "row-count-unchanged":
      return { expected: b[a.table].length, observed: c[a.table].length };
    case "null-count":
      return {
        expected: a.equals,
        observed: orders.filter((o) => o.reference === null).length,
      };
    case "empty-count":
      return {
        expected: a.equals,
        observed: orders.filter((o) => o.reference === "").length,
      };
    case "backfill-complete":
      return {
        expected: a.equals,
        observed: orders.filter(
          (o) => o.reference === null || o.reference === "",
        ).length,
      };
    case "duplicate-count":
      return {
        expected: a.equals,
        observed: orders.length - new Set(orders.map((o) => o.id)).size,
      };
    case "foreign-key-violations": {
      const customers = new Set(c.customers.map((o) => o.id));
      return {
        expected: a.equals,
        observed: orders.filter((o) => !customers.has(o.customerId)).length,
      };
    }
    case "range-violations":
      return {
        expected: a.equals,
        observed: orders.filter(
          (o) => o.amountCents < a.min || o.amountCents > a.max,
        ).length,
      };
    case "aggregate-unchanged": {
      const aggregate = (rows: Dataset["orders"]): number | undefined => {
        if (a.aggregate === "sum")
          return rows.reduce((n, o) => n + o.amountCents, 0);
        if (!rows.length) return undefined;
        return rows.reduce(
          (n, o) =>
            a.aggregate === "min"
              ? Math.min(n, o.amountCents)
              : Math.max(n, o.amountCents),
          rows[0]!.amountCents,
        );
      };
      const expected = aggregate(b.orders),
        observed = aggregate(c.orders);
      if (expected === undefined || observed === undefined)
        return { reason: "EMPTY_AGGREGATE" };
      return { expected, observed };
    }
    case "identity-preserved": {
      const left = new Set(b[a.table].map((o) => o.id)),
        right = new Set(c[a.table].map((o) => o.id));
      const duplicateCount =
        b[a.table].length - left.size + c[a.table].length - right.size;
      return {
        expected: 0,
        observed:
          duplicateCount +
          [...left].filter((id) => !right.has(id)).length +
          [...right].filter((id) => !left.has(id)).length,
      };
    }
    case "selected-values-unchanged":
    case "status-transition": {
      const left = indexRows(b.orders),
        right = indexRows(c.orders);
      if (!left || !right) return { reason: "AMBIGUOUS_IDENTITY" };
      if (a.kind === "selected-values-unchanged") {
        let changes = 0;
        for (const [id, row] of left) {
          const other = right.get(id);
          if (!other || row[a.column] !== other[a.column]) changes++;
        }
        for (const id of right.keys()) if (!left.has(id)) changes++;
        return { expected: 0, observed: changes };
      }
      if (
        left.size !== right.size ||
        [...left.keys()].some((id) => !right.has(id))
      )
        return { reason: "AMBIGUOUS_IDENTITY" };
      let transitions = 0;
      for (const [id, row] of left)
        if (row.status === a.from && right.get(id)!.status === a.to)
          transitions++;
      return { expected: a.equals, observed: transitions };
    }
  }
}
// PASS/FAIL applies only to the in-memory synthetic assertion, never to a database or release.
export function evaluateDatasetAssertions(
  assertions: readonly Assertion[],
  before: Dataset,
  after: Dataset,
  complete: boolean,
) {
  const checks: Check[] = assertions.map((a) => {
    const common = { id: a.id, kind: a.kind };
    if (!complete)
      return {
        ...common,
        result: "INCONCLUSIVE",
        expected: null,
        observed: null,
        reason: "SIMULATION_INCOMPLETE",
      };
    const outcome = evaluate(a, before, after);
    if ("reason" in outcome)
      return {
        ...common,
        result: "INCONCLUSIVE",
        expected: null,
        observed: null,
        reason: outcome.reason,
      };
    return {
      ...common,
      ...outcome,
      result: outcome.expected === outcome.observed ? "PASS" : "FAIL",
      reason: "SYNTHETIC_COMPARISON",
    };
  });
  const counts = { pass: 0, fail: 0, inconclusive: 0 };
  for (const c of checks) {
    if (c.result === "PASS") counts.pass++;
    else if (c.result === "FAIL") counts.fail++;
    else counts.inconclusive++;
  }
  return { checks, counts };
}
export function evaluateSyntheticIntegrity(input: unknown) {
  const simulation = simulateIntegrityCase(input);
  const { checks, counts } = evaluateDatasetAssertions(
    simulation.scenario.assertions,
    simulation.before,
    simulation.after,
    simulation.complete,
  );
  return {
    schemaVersion: 1 as const,
    kind: "synthetic-integrity-report" as const,
    provenance: "synthetic-in-memory" as const,
    assertionCount: checks.length,
    counts,
    checks,
    mutations: simulation.scenario.mutations.length,
    appliedMutations: simulation.applied,
    simulationComplete: simulation.complete,
    simulationResult: counts.fail
      ? ("FAIL" as const)
      : counts.inconclusive
        ? ("INCONCLUSIVE" as const)
        : ("PASS" as const),
    verdict: "INCONCLUSIVE" as const,
    executionStatus: "NOT_RUN" as const,
    executable: false as const,
    limitations: [
      "NO_DATABASE_EXECUTION",
      "FIXTURE_ONLY",
      "NO_PRODUCTION_GUARANTEE",
      "NO_RELEASE_APPROVAL",
    ] as const,
  };
}
