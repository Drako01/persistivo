import type { Dataset } from "./integrity-simulation.js";
import {
  compareRecoveryStates,
  recoveryMetrics,
} from "./recovery-comparison.js";

// Fixed consumer projections for the synthetic fixture, not schema or deployment compatibility.
export function assessCompatibility(
  before: Dataset,
  expanded: Dataset,
  backfilled: Dataset,
  retireLegacy: boolean,
  complete: boolean,
) {
  const legacyExpand = compareRecoveryStates(before, expanded, true).result;
  const legacyBackfill = compareRecoveryStates(before, backfilled, true).result;
  const metrics = recoveryMetrics(backfilled);
  const legacyCompatible =
    complete && legacyExpand === "PASS" && legacyBackfill === "PASS";
  const newCompatible =
    complete &&
    metrics.remainingReferences === 0 &&
    metrics.duplicateOrders === 0 &&
    metrics.duplicateCustomers === 0 &&
    metrics.orphans === 0 &&
    metrics.invalidAmounts === 0;
  const contractAllowed = legacyCompatible && newCompatible && retireLegacy;
  return {
    legacyExpand,
    legacyBackfill,
    legacyCompatible,
    newCompatible,
    legacyRetirementDeclared: retireLegacy,
    contractAllowed,
    result: !complete
      ? ("INCONCLUSIVE" as const)
      : !legacyCompatible || !newCompatible
        ? ("FAIL" as const)
        : !retireLegacy
          ? ("INCONCLUSIVE" as const)
          : ("PASS" as const),
  };
}
