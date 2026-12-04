import { reviewM4WorkspaceChecks } from "./m4-workspace-evidence.js";
import { reviewIndependentRestore } from "./m4-restore-approval.js";
import { reviewWorkspaceRehearsalSnapshots } from "./workspace-rehearsal-snapshot.js";
import { workspaceDurability } from "../../core/src/workspace-sql.js";
import {
  buildWorkspacePlan,
  buildWorkspaceRecovery,
} from "./workspace-plan.js";
import { readIndependentJournal } from "./independent-journal-store.js";
import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import {
  readRuntimeJournal,
  publishRuntimeArtifact,
  rootGuard,
} from "./runtime-journal-store.js";
import {
  createWorkspaceJournal,
  readWorkspaceJournal,
} from "./workspace-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import type { WorkspacePlan } from "./workspace-runtime.js";
type Binding = {
  planSha256: string;
  targetSha256: string;
  executionSha256: string;
  configSha256: string;
};
function parseBinding(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "runId",
    "parentRunId",
    "planSha256",
    "targetSha256",
    "executionSha256",
    "configSha256",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "workspace-runtime-binding")
    throw Error("WORKSPACE_BINDING_INVALID");
  const runId = runtimeRunId(r.runId),
    parentRunId = runtimeRunId(r.parentRunId);
  if (runId === parentRunId) throw Error("WORKSPACE_BINDING_INVALID");
  return {
    schemaVersion: 1 as const,
    kind: "workspace-runtime-binding" as const,
    runId,
    parentRunId,
    planSha256: sha256(r.planSha256),
    targetSha256: sha256(r.targetSha256),
    executionSha256: sha256(r.executionSha256),
    configSha256: sha256(r.configSha256),
  };
}
export async function bindWorkspaceRuntime(
  root: string,
  parentRunId: string,
  plan: WorkspacePlan,
  binding: Binding,
) {
  const { selected, verify } = await rootGuard(root),
    p = await readRuntimeJournal(selected, parentRunId);
  if (
    p.lastPhase !== "backup-verify" ||
    !p.interrupted ||
    p.targetSha256 !== binding.targetSha256 ||
    p.executionSha256 !== binding.executionSha256 ||
    p.configSha256 !== binding.configSha256 ||
    plan.planSha256 !== binding.planSha256
  )
    throw Error("WORKSPACE_PARENT_MISMATCH");
  const j = await createWorkspaceJournal(selected, plan.planSha256, plan.steps);
  const r = parseBinding({
    schemaVersion: 1,
    kind: "workspace-runtime-binding",
    runId: j.runId,
    parentRunId,
    ...binding,
  });
  await verify();
  await publishRuntimeArtifact(
    selected,
    "workspace-binding-" + j.runId + ".json",
    JSON.stringify(r) + "\n",
  );
  await verify();
  return j;
}
export async function reviewBoundWorkspace(
  root: string,
  plan: WorkspacePlan,
  input: string,
) {
  const id = runtimeRunId(input),
    { selected, verify } = await rootGuard(root),
    file = "workspace-binding-" + id + ".json";
  const raw = await readLocalJson(selected, file, 8192),
    b = parseBinding(raw.value);
  if (b.runId !== id || b.planSha256 !== plan.planSha256)
    throw Error("WORKSPACE_BINDING_MISMATCH");
  const p = await readRuntimeJournal(selected, b.parentRunId),
    child = await readWorkspaceJournal(
      selected,
      id,
      plan.planSha256,
      plan.steps,
    );
  const parentMatched =
    p.targetSha256 === b.targetSha256 &&
    p.executionSha256 === b.executionSha256 &&
    p.configSha256 === b.configSha256;
  const parentClean =
    parentMatched &&
    !p.residual &&
    !p.interrupted &&
    p.claimedCleanup === "CLEANED";
  if (
    hash((await readLocalJson(selected, file, 8192)).bytes) !== hash(raw.bytes)
  )
    throw Error("WORKSPACE_BINDING_CHANGED");
  const m4Checks =
    plan.m4 || plan.invariants
      ? await reviewM4WorkspaceChecks(
          selected,
          {
            runId: id,
            planSha256: plan.planSha256,
            targetSha256: b.targetSha256,
          },
          plan,
          p.claimedResult === "PASS",
        ).catch((error) => {
          if (p.claimedResult === "PASS") throw error;
          return null;
        })
      : null;
  await verify();
  return {
    ...child,
    ...(plan.m4 || plan.invariants ? { m4Checks } : {}),
    commitAcknowledged: child.completed === plan.steps.length,
    ...workspaceDurability(
      plan.steps.map((s) => s.sql),
      child.completed,
      child.pending || child.unknown,
      child.failed,
    ),
    kind: "bound-workspace-review" as const,
    parentMatched,
    parentClean,
    parentClaimedResult: p.claimedResult,
    parentChainSha256: p.chainSha256,
    bindingSha256: hash(raw.bytes),
    rehearsalSnapshots: await reviewWorkspaceRehearsalSnapshots(
      selected,
      { runId: id, planSha256: b.planSha256, targetSha256: b.targetSha256 },
      child.chainSha256,
    )
      .then((v) => ({
        completeness: v.completeness,
        effect: v.effect,
        beforeSha256: v.before.artifactSha256,
        afterSha256: v.after.artifactSha256,
        beforeSchemaSha256: v.before.schemaSha256,
        afterSchemaSha256: v.after.schemaSha256,
        beforeDataSha256: v.before.dataSha256,
        afterDataSha256: v.after.dataSha256,
        ...(plan.invariants
          ? { comparableSha256: v.after.comparableSha256 }
          : {}),
        comparable: v.drift.comparable,
        differences: v.drift.differences.length,
      }))
      .catch(() => null),
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}

export async function reviewRecoveryWorkspace(
  root: string,
  config: string,
  selection: string,
  input: string,
) {
  const id = runtimeRunId(input),
    { selected, verify } = await rootGuard(root);
  const raw = await readLocalJson(
      selected,
      "workspace-binding-" + id + ".json",
      8192,
    ),
    binding = parseBinding(raw.value);
  if (binding.runId !== id) throw Error("WORKSPACE_BINDING_MISMATCH");
  const recovery = await buildWorkspaceRecovery(selected, config, selection);
  const plan = [recovery.up, recovery.down, recovery.forward].find(
    (p) => p.planSha256 === binding.planSha256,
  );
  if (!plan) throw Error("WORKSPACE_RECOVERY_BINDING_MISMATCH");
  const result = await reviewBoundWorkspace(selected, plan, id),
    current = await buildWorkspaceRecovery(selected, config, selection);
  if (
    current.selectionSha256 !== recovery.selectionSha256 ||
    current.up.planSha256 !== recovery.up.planSha256 ||
    current.down.planSha256 !== recovery.down.planSha256 ||
    current.forward.planSha256 !== recovery.forward.planSha256
  )
    throw Error("WORKSPACE_RECOVERY_CHANGED");
  await verify();
  return {
    ...result,
    stage: plan.manifest.stage,
    parentPlanSha256: plan.manifest.parentPlanSha256,
    selectionSha256: recovery.selectionSha256,
  };
}
export async function reviewIndependentWorkspace(
  root: string,
  config: string,
  input: string,
) {
  const id = runtimeRunId(input),
    { selected, verify } = await rootGuard(root),
    plan = await buildWorkspacePlan(selected, config);
  const file = "workspace-independent-binding-" + id + ".json",
    raw = await readLocalJson(selected, file, 8192);
  const r = exactRecord(raw.value, [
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
    r.schemaVersion !== 1 ||
    r.kind !== "workspace-independent-binding" ||
    runtimeRunId(r.runId) !== id ||
    sha256(r.planSha256) !== plan.planSha256
  )
    throw Error("WORKSPACE_INDEPENDENT_BINDING_MISMATCH");
  const parent = await readIndependentJournal(
      selected,
      runtimeRunId(r.parentRunId),
    ),
    child = await readWorkspaceJournal(
      selected,
      id,
      plan.planSha256,
      plan.steps,
    );
  const parentMatched =
    parent.originSha256 === sha256(r.targetSha256) &&
    parent.executionSha256 === sha256(r.executionSha256) &&
    parent.configSha256 === sha256(r.configSha256);
  const parentClean =
    parentMatched &&
    !parent.interrupted &&
    !parent.originResidual &&
    !parent.destinationResidual;
  if (
    hash((await readLocalJson(selected, file, 8192)).bytes) !==
      hash(raw.bytes) ||
    (await buildWorkspacePlan(selected, config)).planSha256 !== plan.planSha256
  )
    throw Error("WORKSPACE_INDEPENDENT_BINDING_CHANGED");
  const m4Checks =
    plan.m4 || plan.invariants
      ? await reviewM4WorkspaceChecks(
          selected,
          {
            runId: id,
            planSha256: plan.planSha256,
            targetSha256: sha256(r.targetSha256),
          },
          plan,
          parent.claimedResult === "PASS",
        ).catch((error) => {
          if (parent.claimedResult === "PASS") throw error;
          return null;
        })
      : null;
  if (plan.invariants && parent.claimedResult === "PASS") {
    if (parent.backupTransfer?.result !== "PASS")
      throw Error("M4_BACKUP_EVIDENCE_MISSING");
    if (!parent.restoreApprovalSha256 || !parent.planSha256)
      throw Error("M4_PG_RESTORE_RECEIPT_MISSING");
    const receipt = await reviewIndependentRestore(
      selected,
      parent.runId,
      parent.restoreApprovalSha256,
      {
        planSha256: parent.planSha256,
        sourceSha256: plan.manifest.projectSha256,
        targetSha256: parent.originSha256,
        executionSha256: parent.executionSha256,
      },
    );
    if (
      receipt.baselineSha256 !== parent.originSnapshotSha256 ||
      receipt.originSha256 !== parent.originSha256 ||
      receipt.destinationSha256 !== parent.destinationSha256
    )
      throw Error("M4_PG_RESTORE_RECEIPT_UNBOUND");
  }
  await verify();
  return {
    ...child,
    ...(plan.m4 || plan.invariants ? { m4Checks } : {}),
    ...(parent.restoreApprovalSha256
      ? { restoreApprovalSha256: parent.restoreApprovalSha256 }
      : {}),
    ...(parent.backupTransfer ? { backupTransfer: parent.backupTransfer } : {}),
    kind: "independent-workspace-review" as const,
    parentMatched,
    parentClean,
    archiveSha256: parent.archiveSha256,
    snapshotsMatch: parent.snapshotsMatch,
    parentClaimedResult: parent.claimedResult,
    parentChainSha256: parent.chainSha256,
    bindingSha256: hash(raw.bytes),
    rehearsalSnapshots: await reviewWorkspaceRehearsalSnapshots(
      selected,
      {
        runId: id,
        planSha256: plan.planSha256,
        targetSha256: sha256(r.targetSha256),
      },
      child.chainSha256,
    )
      .then((v) => ({
        completeness: v.completeness,
        effect: v.effect,
        beforeSha256: v.before.artifactSha256,
        afterSha256: v.after.artifactSha256,
        beforeSchemaSha256: v.before.schemaSha256,
        afterSchemaSha256: v.after.schemaSha256,
        beforeDataSha256: v.before.dataSha256,
        afterDataSha256: v.after.dataSha256,
        comparable: v.drift.comparable,
        differences: v.drift.differences.length,
      }))
      .catch(() => null),
    release: "INCONCLUSIVE" as const,
  };
}
