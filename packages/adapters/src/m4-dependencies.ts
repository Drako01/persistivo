import type { M4Policy } from "../../core/src/m4-policy.js";
import { verifyContractivoCompatibility } from "./m4-contractivo.js";
import type { RelationalPlan } from "../../core/src/relational-plan.js";
import { readRelationalEvidence } from "./relational-evidence.js";
import { reviewRelationalJournal } from "./relational-journal.js";

export async function verifyM4Dependencies(
  root: string,
  plan: RelationalPlan,
  sourceSha256: string,
) {
  const spec = plan.m4?.compensation;
  if (spec) {
    if (sourceSha256 === spec.sourceSha256)
      throw Error("M4_COMPENSATION_REPLAY");
    const { evidence, sha256, planBinding } = await readRelationalEvidence(
      root,
      spec.runId,
    );
    const journal = await reviewRelationalJournal(root, spec.runId);
    const stage = evidence.stages.at(-1);
    const baseline = evidence.stages.find(
      (s) => s.stage === "setup" && s.result === "PASS",
    );
    const prior = evidence.stages.at(-2);
    // A failed down may roll back cleanly while the previous up remains durable.
    // Accept only a known observed state different from the initial baseline.
    const durablePrior =
      !!stage &&
      !!prior &&
      !!baseline &&
      stage.stage !== "up" &&
      prior.result === "PASS" &&
      stage.rollbackVerified &&
      stage.schemaSha256 === prior.schemaSha256 &&
      stage.dataSha256 === prior.dataSha256 &&
      (stage.schemaSha256 !== baseline.schemaSha256 ||
        stage.dataSha256 !== baseline.dataSha256);
    if (
      !planBinding.bound ||
      journal.pending ||
      journal.unknown ||
      journal.provisionUnknown ||
      journal.lifecycle !== "COMPLETED" ||
      journal.terminalResult !== "FAIL" ||
      evidence.result !== "FAIL" ||
      evidence.cleanup !== "CLEANED" ||
      evidence.engine !== plan.engine ||
      evidence.version !== plan.version ||
      evidence.sourceSha256 !== spec.sourceSha256 ||
      evidence.planSha256 !== spec.planSha256 ||
      sha256 !== spec.evidenceSha256 ||
      !stage ||
      stage.stage !== spec.stage ||
      stage.result !== "FAIL" ||
      (!(stage.partialEffects && !stage.rollbackVerified) && !durablePrior) ||
      stage.schemaSha256 !== spec.schemaSha256 ||
      stage.dataSha256 !== spec.dataSha256
    )
      throw Error("M4_COMPENSATION_PREDECESSOR_UNBOUND");
  }
  await verifyContractivoReceipt(root, plan.m4?.expandContract);
}

export async function verifyContractivoReceipt(
  root: string,
  contract: M4Policy["expandContract"],
) {
  if (contract?.externalContractivoFile)
    await verifyContractivoCompatibility(
      root,
      contract.externalContractivoFile,
      contract.externalContractivoSha256!,
      contract.legacy,
      contract.modern,
    );
}

// Never use predecessor state as a target or replay its SQL. A separately
// authored synthetic setup must independently reproduce its exact observed state.
export function verifyCompensationBaseline(
  plan: RelationalPlan,
  baseline: { schemaSha256: string; dataSha256: string },
) {
  const spec = plan.m4?.compensation;
  if (
    spec &&
    (spec.schemaSha256 !== baseline.schemaSha256 ||
      spec.dataSha256 !== baseline.dataSha256)
  )
    throw Error("M4_COMPENSATION_BASELINE_MISMATCH");
}
