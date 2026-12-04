import type { WorkspacePlan } from "./workspace-runtime.js";
import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { readRuntimeJournal } from "./runtime-journal-store.js";
import { readWorkspaceJournal } from "./workspace-journal-store.js";
import { reviewWorkspaceRehearsalSnapshots } from "./workspace-rehearsal-snapshot.js";
import { workspaceDurability } from "../../core/src/workspace-sql.js";

export async function verifyWorkspaceCompensation(
  root: string,
  plan: WorkspacePlan,
  prior: WorkspacePlan,
) {
  const spec = plan.compensation;
  if (!spec) return;
  if (
    prior.compensation ||
    prior.planSha256 !== spec.planSha256 ||
    prior.manifest.projectSha256 !== spec.sourceSha256 ||
    prior.manifest.version !== plan.manifest.version ||
    prior.planSha256 === plan.planSha256
  )
    throw Error("M4_PG_COMPENSATION_PREDECESSOR");
  const raw = await readLocalJson(
    root,
    "workspace-evidence-" + spec.parentRunId + ".json",
    65536,
  );
  if (hash(raw.bytes) !== spec.evidenceSha256)
    throw Error("M4_PG_COMPENSATION_EVIDENCE_CHANGED");
  const artifact = raw.value as {
    schemaVersion: number;
    kind: string;
    parentRunId: string;
    report: {
      result: string;
      workspaceResult: {
        runId: string;
        planSha256: string;
        result: string;
        ownedAfter: { artifactSha256: string };
      };
    };
  };
  const reported = artifact.report?.workspaceResult;
  if (
    artifact.schemaVersion !== 1 ||
    artifact.kind !== "workspace-runtime-evidence" ||
    artifact.parentRunId !== spec.parentRunId ||
    artifact.report?.result !== "FAIL" ||
    reported?.result !== "FAIL" ||
    reported?.runId !== spec.runId ||
    reported?.planSha256 !== spec.planSha256
  )
    throw Error("M4_PG_COMPENSATION_PREDECESSOR");
  const parent = await readRuntimeJournal(root, spec.parentRunId);
  const rawBinding = await readLocalJson(
    root,
    "workspace-binding-" + spec.runId + ".json",
    8192,
  );
  const binding = exactRecord(rawBinding.value, [
    "schemaVersion",
    "kind",
    "runId",
    "parentRunId",
    "planSha256",
    "targetSha256",
    "executionSha256",
    "configSha256",
  ]);
  if (
    binding.schemaVersion !== 1 ||
    binding.kind !== "workspace-runtime-binding" ||
    binding.runId !== spec.runId ||
    binding.parentRunId !== spec.parentRunId ||
    binding.planSha256 !== spec.planSha256 ||
    parent.interrupted ||
    parent.residual ||
    parent.claimedCleanup !== "CLEANED" ||
    parent.claimedResult !== "FAIL" ||
    binding.targetSha256 !== parent.targetSha256 ||
    binding.configSha256 !== parent.configSha256 ||
    binding.executionSha256 !== parent.executionSha256
  )
    throw Error("M4_PG_COMPENSATION_PREDECESSOR");
  const child = await readWorkspaceJournal(
    root,
    spec.runId,
    prior.planSha256,
    prior.steps,
  );
  const durability = workspaceDurability(
    prior.steps.map((s) => s.sql),
    child.completed,
    child.pending || child.unknown,
    child.failed,
  );
  if (
    child.pending ||
    child.unknown ||
    !durability.durableBoundaries ||
    durability.commitUncertain
  )
    throw Error("M4_PG_COMPENSATION_UNCERTAIN");
  const snapshots = await reviewWorkspaceRehearsalSnapshots(
    root,
    {
      runId: spec.runId,
      planSha256: spec.planSha256,
      targetSha256: sha256(binding.targetSha256),
    },
    child.chainSha256,
  );
  if (
    snapshots.completeness !== "SUPPORTED_SUBSET" ||
    snapshots.effect !== "CHANGED" ||
    snapshots.after.artifactSha256 !== reported.ownedAfter?.artifactSha256 ||
    snapshots.after.comparableSha256 !== spec.snapshotSha256
  )
    throw Error("M4_PG_COMPENSATION_BASELINE_UNBOUND");
}
