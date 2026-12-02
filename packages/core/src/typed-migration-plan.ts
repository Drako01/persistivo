import {
  parseTypedMigration,
  typedMigrationPolicy,
  type OperationKind,
} from "./typed-migration-contract.js";
import {
  initialFixtureState,
  transition,
  fixtureMetrics,
  type FixtureState,
} from "./typed-migration-state.js";
export type PlannedGroup = {
  ordinal: number;
  mode: "commit" | "rollback";
  expected: "success" | "constraint-failure";
  operations: OperationKind[];
  before: FixtureState;
  after: FixtureState;
  failureAt: number | null;
  outcome:
    | "PLANNED_COMMIT"
    | "PLANNED_ROLLBACK"
    | "PLANNED_CONSTRAINT_FAILURE"
    | "BLOCKED";
};
export function planTypedMigration(value: unknown) {
  const input = parseTypedMigration(value);
  let state = initialFixtureState(),
    blocked = false;
  const groups: PlannedGroup[] = [];
  for (const [i, g] of input.groups.entries()) {
    const before = { ...state };
    let candidate = { ...state },
      failureAt: number | null = null,
      reason: string | null = null;
    if (blocked) break;
    for (const [j, op] of g.operations.entries()) {
      const r = transition(candidate, op.kind);
      if (!r.ok) {
        failureAt = j + 1;
        reason = r.reason;
        break;
      }
      candidate = r.state;
    }
    let outcome: PlannedGroup["outcome"] = "BLOCKED";
    if (
      g.expected === "constraint-failure" &&
      reason === "CONSTRAINT_FAILURE" &&
      failureAt === g.operations.length
    ) {
      outcome = "PLANNED_CONSTRAINT_FAILURE";
    } else if (g.expected === "success" && failureAt === null) {
      outcome = g.mode === "commit" ? "PLANNED_COMMIT" : "PLANNED_ROLLBACK";
      if (g.mode === "commit") state = candidate;
    } else blocked = true;
    groups.push({
      ordinal: i + 1,
      mode: g.mode,
      expected: g.expected,
      operations: g.operations.map((o) => o.kind),
      before,
      after: { ...state },
      failureAt,
      outcome,
    });
  }
  return {
    kind: "typed-fixture-plan" as const,
    policy: typedMigrationPolicy,
    groups,
    requestedGroups: input.groups.length,
    blocked,
    finalState: state,
    metrics: fixtureMetrics(state),
    verdict: "BLOCKED" as const,
    executable: false as const,
    executionStatus: "NOT_RUN" as const,
  };
}
