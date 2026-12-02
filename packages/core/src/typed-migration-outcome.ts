import type { PlannedGroup } from "./typed-migration-plan.js";
export type CommandOutcome =
  | { kind: "success" }
  | { kind: "sql-error"; sqlState: string }
  | { kind: "unknown" };
export function classifyGroupOutcome(
  group: PlannedGroup,
  outcome: CommandOutcome,
) {
  if (group.outcome === "BLOCKED") return "BLOCKED" as const;
  if (outcome.kind === "unknown") return "INCONCLUSIVE" as const;
  if (group.expected === "constraint-failure")
    return outcome.kind === "sql-error" && outcome.sqlState === "23502"
      ? ("EXPECTED_FAILURE" as const)
      : ("FAIL" as const);
  return outcome.kind === "success"
    ? group.mode === "commit"
      ? ("COMMITTED" as const)
      : ("ROLLED_BACK" as const)
    : ("FAIL" as const);
}
export function reconcileGroupObservation(
  outcome: ReturnType<typeof classifyGroupOutcome>,
  matched: boolean,
) {
  if (outcome === "BLOCKED" || outcome === "INCONCLUSIVE") return outcome;
  if (outcome === "FAIL" || !matched) return "FAIL" as const;
  return "PASS" as const;
}
