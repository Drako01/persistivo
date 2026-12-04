import type { RelationalPlan } from "../../core/src/relational-plan.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { readRelationalEvidence } from "./relational-evidence.js";
import { reviewRelationalJournal } from "./relational-journal.js";

export async function verifyM4Dependencies(root: string, plan: RelationalPlan, sourceSha256: string) {
  const spec = plan.m4?.compensation;
  if (spec) {
    if (sourceSha256 === spec.sourceSha256) throw Error("M4_COMPENSATION_REPLAY");
    const { evidence, sha256, planBinding } = await readRelationalEvidence(root, spec.runId);
    const journal = await reviewRelationalJournal(root, spec.runId);
    const stage = evidence.stages.at(-1);
    if (
      !planBinding.bound || journal.pending || journal.unknown || journal.provisionUnknown ||
      journal.lifecycle !== "COMPLETED" || journal.terminalResult !== "FAIL" ||
      evidence.result !== "FAIL" || evidence.cleanup !== "CLEANED" ||
      evidence.engine !== plan.engine || evidence.version !== plan.version ||
      evidence.sourceSha256 !== spec.sourceSha256 || evidence.planSha256 !== spec.planSha256 ||
      sha256 !== spec.evidenceSha256 || !stage || stage.stage !== spec.stage ||
      stage.result !== "FAIL" || !stage.partialEffects || stage.rollbackVerified ||
      stage.schemaSha256 !== spec.schemaSha256 || stage.dataSha256 !== spec.dataSha256
    ) throw Error("M4_COMPENSATION_PREDECESSOR_UNBOUND");
  }
  const contract = plan.m4?.expandContract;
  if (contract?.externalContractivoFile) {
    const raw = await readLocalJson(root, contract.externalContractivoFile, 16384);
    if (hash(raw.bytes) !== contract.externalContractivoSha256)
      throw Error("M4_CONTRACTIVO_CHANGED");
    const receipt = exactRecord(raw.value, ["schemaVersion", "producer", "kind", "legacy", "modern", "verdict"]);
    if (receipt.schemaVersion !== 1 || receipt.producer !== "contractivo" ||
        receipt.kind !== "consumer-compatibility" || receipt.verdict !== "compatible" ||
        JSON.stringify(receipt.legacy) !== JSON.stringify(contract.legacy) ||
        JSON.stringify(receipt.modern) !== JSON.stringify(contract.modern))
      throw Error("M4_CONTRACTIVO_INCOMPATIBLE");
  }
}

// Never use predecessor state as a target or replay its SQL. A separately
// authored synthetic setup must independently reproduce its exact observed state.
export function verifyCompensationBaseline(plan: RelationalPlan, baseline: { schemaSha256: string; dataSha256: string }) {
  const spec = plan.m4?.compensation;
  if (spec && (spec.schemaSha256 !== baseline.schemaSha256 || spec.dataSha256 !== baseline.dataSha256))
    throw Error("M4_COMPENSATION_BASELINE_MISMATCH");
}
