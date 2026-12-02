import { parseRecoveryCase } from "./recovery-contract.js";
import { generateSyntheticFixture } from "./synthetic-fixture.js";
import {
  applySyntheticMutation,
  cloneDataset,
  type Dataset,
} from "./integrity-simulation.js";
import type { Mutation } from "./integrity-contract.js";
import { evaluateDatasetAssertions } from "./integrity-evaluator.js";
import {
  compareRecoveryStates,
  recoveryMetrics,
} from "./recovery-comparison.js";
import { assessCompatibility } from "./recovery-compatibility.js";

function apply(
  data: Dataset,
  mutations: readonly Mutation[],
  stopBefore: number | null,
) {
  let applied = 0;
  for (const mutation of mutations) {
    if (applied === stopBefore)
      return { applied, outcome: "injected" as const };
    try {
      applySyntheticMutation(data, mutation);
    } catch {
      return { applied, outcome: "unexpected" as const };
    }
    applied++;
  }
  return { applied, outcome: "completed" as const };
}
export function evaluateSyntheticRecovery(input: unknown) {
  const scenario = parseRecoveryCase(input);
  const fixture = generateSyntheticFixture(scenario.fixture);
  const before: Dataset = {
    customers: fixture.customers,
    orders: fixture.orders,
  };
  const working = cloneDataset(before);
  const backup =
    scenario.recovery.mode === "backup-restore" ? cloneDataset(before) : null;
  const migration = apply(working, scenario.migration, scenario.failure.after);
  const afterMigration = cloneDataset(working);
  let final = working;
  let recoveredMutations = 0;
  let recoveryStatus: "NOT_RUN" | "COMPLETED" | "FAILED" | "BLOCKED" =
    "NOT_RUN";
  const mode = scenario.recovery.mode;
  let separateRestoreTarget = false;
  // An unexpected error or interruption has unknown outcome: never retry or recover automatically.
  if (
    migration.outcome === "unexpected" ||
    scenario.failure.kind === "interruption"
  ) {
    recoveryStatus = "BLOCKED";
  } else if (mode === "transactional-rollback") {
    if (migration.outcome === "injected") {
      final = cloneDataset(before);
      recoveryStatus = "COMPLETED";
    }
  } else if (mode === "backup-restore" && backup) {
    final = cloneDataset(backup);
    separateRestoreTarget = true;
    recoveryStatus = "COMPLETED";
  } else {
    const recovery = apply(working, scenario.recovery.mutations, null);
    recoveredMutations = recovery.applied;
    recoveryStatus = recovery.outcome === "completed" ? "COMPLETED" : "FAILED";
  }
  const complete = recoveryStatus === "COMPLETED";
  const comparison = compareRecoveryStates(before, final);
  const migrationComparison = compareRecoveryStates(before, afterMigration);
  const checks = evaluateDatasetAssertions(
    scenario.assertions,
    before,
    final,
    complete,
  );
  const compatibility =
    mode === "expand-contract"
      ? assessCompatibility(
          before,
          afterMigration,
          final,
          scenario.recovery.retireLegacy,
          complete,
        )
      : null;
  const metrics = recoveryMetrics(final);
  const preservation = !comparison.comparable
    ? ("INCONCLUSIVE" as const)
    : comparison.missing !== 0 ||
        comparison.added !== 0 ||
        metrics.orphans > 0 ||
        metrics.invalidAmounts > 0
      ? ("FAIL" as const)
      : ("PASS" as const);
  const exactRequired =
    mode === "transactional-rollback" ||
    mode === "backup-restore" ||
    mode === "authored-down";
  const result = !complete
    ? "INCONCLUSIVE"
    : checks.counts.fail ||
        preservation === "FAIL" ||
        (exactRequired && comparison.result === "FAIL") ||
        compatibility?.result === "FAIL"
      ? "FAIL"
      : checks.counts.inconclusive ||
          preservation === "INCONCLUSIVE" ||
          (exactRequired && comparison.result === "INCONCLUSIVE") ||
          compatibility?.result === "INCONCLUSIVE"
        ? "INCONCLUSIVE"
        : "PASS";
  return {
    schemaVersion: 1 as const,
    kind: "synthetic-recovery-report" as const,
    provenance: "synthetic-in-memory" as const,
    mode,
    failureKind: scenario.failure.kind,
    migrationOutcome: migration.outcome,
    appliedMutations: migration.applied,
    recoveredMutations,
    recoveryStatus,
    separateRestoreTarget,
    preservation: complete ? preservation : "INCONCLUSIVE",
    comparison,
    migrationComparison,
    compatibility,
    snapshots: {
      before: recoveryMetrics(before),
      afterMigration: recoveryMetrics(afterMigration),
      afterRecovery: metrics,
    },
    ...checks,
    simulationResult: result,
    simulationComplete: complete,
    verdict: "INCONCLUSIVE" as const,
    executionStatus: "NOT_RUN" as const,
    executable: false as const,
    cleanupAuthorized: false as const,
    limitations: [
      "NO_DATABASE_EXECUTION",
      "NO_DDL_OR_SCHEMA_OBSERVATION",
      "NO_RUNTIME_ISOLATION_ATTESTATION",
      "FIXTURE_ONLY",
      "NO_PRODUCTION_GUARANTEE",
      "NO_RELEASE_APPROVAL",
    ] as const,
  };
}
