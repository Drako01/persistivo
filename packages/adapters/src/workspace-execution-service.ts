import { approveIndependentRestore } from "./m4-restore-approval.js";
import { persistM4WorkspaceCheck } from "./m4-workspace-evidence.js";
import { reconcileWorkspaceObservations } from "./workspace-evidence-reconciliation.js";
import { persistWorkspaceRehearsalSnapshot } from "./workspace-rehearsal-snapshot.js";
import { withOwnedRun, verifyOwnedRun } from "./owned-run.js";
import { progressCounter, type RuntimeObserver } from "./operation-progress.js";
import { ownershipRecorder } from "./workspace-owned-recovery.js";
import {
  buildWorkspacePlan,
  buildWorkspaceRecovery,
} from "./workspace-plan.js";
import { loadRuntimeConfig } from "./runtime-preflight.js";
import { withLocalDocker } from "./docker-local.js";
import {
  createRuntimeJournal,
  publishRuntimeArtifact,
} from "./runtime-journal-store.js";
import {
  bindWorkspaceRuntime,
  reviewBoundWorkspace,
  reviewIndependentWorkspace,
} from "./workspace-runtime-store.js";
import { qualifyRuntime, type Approve } from "./runtime-qualification.js";
import { qualifyIndependentRecovery } from "./independent-recovery.js";
import {
  createIndependentJournal,
  readIndependentJournal,
} from "./independent-journal-store.js";
import {
  createWorkspaceJournal,
  readWorkspaceJournal,
} from "./workspace-journal-store.js";
type Options = {
  root: string;
  project: string;
  draft: string;
  selection?: string;
  approve: Approve;
  current: () => boolean;
  cancelled: () => boolean;
  observer?: RuntimeObserver;
};
const equalRecovery = (
  a: Awaited<ReturnType<typeof buildWorkspaceRecovery>> | undefined,
  b: Awaited<ReturnType<typeof buildWorkspaceRecovery>> | undefined,
) =>
  (!a && !b) ||
  (!!a &&
    !!b &&
    a.selectionSha256 === b.selectionSha256 &&
    a.up.planSha256 === b.up.planSha256 &&
    a.down.planSha256 === b.down.planSha256 &&
    a.forward.planSha256 === b.forward.planSha256);
async function executeOwnedWorkspaceInternal(o: Options) {
  const recovery = o.selection
      ? await buildWorkspaceRecovery(o.root, o.project, o.selection)
      : undefined,
    plan = recovery?.up ?? (await buildWorkspacePlan(o.root, o.project)),
    { config, configSha256 } = await loadRuntimeConfig(o.root, o.draft);
  if (
    plan.m4?.backupFault ||
    recovery?.down.m4?.backupFault ||
    recovery?.forward.m4?.backupFault
  )
    throw Error("M4_FAULT_REQUIRES_INDEPENDENT_RESTORE");
  const current = async () => {
    try {
      await verifyOwnedRun(o.root);
      if (!o.current() || o.cancelled()) return false;
      const latest = o.selection
        ? await buildWorkspaceRecovery(o.root, o.project, o.selection)
        : undefined;
      return (
        equalRecovery(recovery, latest) &&
        (latest?.up ?? (await buildWorkspacePlan(o.root, o.project)))
          .planSha256 === plan.planSha256 &&
        (await loadRuntimeConfig(o.root, o.draft)).configSha256 ===
          configSha256 &&
        o.current() &&
        !o.cancelled()
      );
    } catch {
      return false;
    }
  };
  if (!(await current())) throw Error("WORKSPACE_STALE");
  const parent = await createRuntimeJournal(o.root),
    recordOwnership = await ownershipRecorder(
      o.root,
      parent.runId,
      configSha256,
    );
  const notify = progressCounter(o.observer);
  const report = await withLocalDocker((run, _fixed, session) =>
    qualifyRuntime(
      run,
      config,
      configSha256,
      o.approve,
      {
        current,
        cancelled: o.cancelled,
        ownershipCurrent: () => verifyOwnedRun(o.root),
      },
      undefined,
      async (checkpoint) => {
        await parent.append(checkpoint);
        notify(checkpoint.phase);
      },
      undefined,
      undefined,
      {
        plan,
        recovery,
        session,
        current,
        recordOwnership,
        snapshot: async (binding, point, query) => {
          const stage = [plan, recovery?.down, recovery?.forward].find(
            (p) => p?.planSha256 === binding.planSha256,
          );
          if (!stage) throw Error("WORKSPACE_SNAPSHOT_PLAN");
          const chain =
            point === "after"
              ? await readWorkspaceJournal(
                  o.root,
                  binding.runId,
                  stage.planSha256,
                  stage.steps,
                )
                  .then((j) => j.chainSha256)
                  .catch(() => null)
              : undefined;
          return persistWorkspaceRehearsalSnapshot(
            o.root,
            binding,
            point,
            query,
            chain,
          );
        },
        lockWaiting: (id) => notify("lock:waiting:" + id),
        checkpoint: async (binding, event) => {
          await persistM4WorkspaceCheck(
            o.root,
            binding,
            event,
            [plan, recovery?.down, recovery?.forward].find(
              (p) => p?.planSha256 === binding.planSha256,
            )!,
          );
          notify(
            "m4:" + event.stage + ":" + event.phase + ":" + event.check?.id,
          );
        },
        open: (binding, stage) =>
          bindWorkspaceRuntime(o.root, parent.runId, stage, binding),
      },
    ),
  );
  const review = report.workspaceResult
    ? await reviewBoundWorkspace(
        o.root,
        plan,
        report.workspaceResult.runId,
      ).catch(() => null)
    : null;
  const recoveryReviews = await Promise.all(
    (report.workspaceResult?.recovery ?? []).map((x) =>
      recovery
        ? reviewBoundWorkspace(
            o.root,
            x.stage === "down" ? recovery.down : recovery.forward,
            x.runId,
          ).catch(() => null)
        : null,
    ),
  );
  const evidenceBound =
    !!report.workspaceResult &&
    reconcileWorkspaceObservations(
      [report.workspaceResult, ...report.workspaceResult.recovery],
      [review, ...recoveryReviews],
    );
  const effective =
    report.result === "PASS" && !evidenceBound
      ? ("INCONCLUSIVE" as const)
      : report.result;
  const evidence = {
    schemaVersion: 1,
    kind: "workspace-runtime-evidence",
    evidenceBound,
    parentRunId: parent.runId,
    report: { ...report, claimedResult: report.result, result: effective },
    review,
    recoveryReviews,
  };
  let evidencePersisted = false;
  if (report.journalPersisted) {
    try {
      await publishRuntimeArtifact(
        o.root,
        "workspace-evidence-" + parent.runId + ".json",
        JSON.stringify(evidence) + "\n",
      );
      evidencePersisted = true;
    } catch {}
  }
  return {
    ...evidence,
    evidencePersisted,
    report: {
      ...evidence.report,
      result:
        effective === "PASS" && !evidencePersisted
          ? ("INCONCLUSIVE" as const)
          : effective,
    },
  };
}
async function executeIndependentWorkspaceInternal(o: Options) {
  if (o.selection) throw Error("INDEPENDENT_SELECTION_BLOCKED");
  const plan = await buildWorkspacePlan(o.root, o.project),
    { config, configSha256 } = await loadRuntimeConfig(o.root, o.draft);
  const current = async () => {
    try {
      await verifyOwnedRun(o.root);
      return (
        o.current() &&
        !o.cancelled() &&
        (await loadRuntimeConfig(o.root, o.draft)).configSha256 ===
          configSha256 &&
        (await buildWorkspacePlan(o.root, o.project)).planSha256 ===
          plan.planSha256 &&
        o.current() &&
        !o.cancelled()
      );
    } catch {
      return false;
    }
  };
  if (!(await current())) throw Error("WORKSPACE_STALE");
  const journal = await createIndependentJournal(o.root),
    recordOwnership = await ownershipRecorder(
      o.root,
      journal.runId,
      configSha256,
    );
  const notify = progressCounter(o.observer);
  const report = await withLocalDocker((run, _fixed, session) =>
    qualifyIndependentRecovery(
      run,
      config,
      configSha256,
      o.approve,
      {
        current,
        cancelled: o.cancelled,
        ownershipCurrent: () => verifyOwnedRun(o.root),
      },
      async (checkpoint) => {
        await journal.append(checkpoint);
        notify(checkpoint.phase);
      },
      undefined,
      {
        plan,
        session,
        recordOwnership,
        snapshot: async (binding, point, query) => {
          if (binding.planSha256 !== plan.planSha256)
            throw Error("WORKSPACE_SNAPSHOT_PLAN");
          const chain =
            point === "after"
              ? await readWorkspaceJournal(
                  o.root,
                  binding.runId,
                  plan.planSha256,
                  plan.steps,
                )
                  .then((j) => j.chainSha256)
                  .catch(() => null)
              : undefined;
          return persistWorkspaceRehearsalSnapshot(
            o.root,
            binding,
            point,
            query,
            chain,
          );
        },
        lockWaiting: (id) => notify("lock:waiting:" + id),
        checkpoint: async (binding, event) => {
          await persistM4WorkspaceCheck(o.root, binding, event, plan);
          notify(
            "m4:" + event.stage + ":" + event.phase + ":" + event.check?.id,
          );
        },
        restoreApproval: (binding, deadline, active) =>
          approveIndependentRestore(
            o.root,
            {
              runId: journal.runId,
              planSha256: binding.planSha256,
              sourceSha256: plan.manifest.projectSha256,
              targetSha256: binding.originSha256,
              parentExecutionSha256: binding.executionSha256,
              baselineSha256: binding.baselineSha256,
              originSha256: binding.originSha256,
              destinationSha256: binding.destinationSha256,
            },
            o.approve,
            active,
            deadline,
          ),
        open: async (binding) => {
          const j = await createWorkspaceJournal(
            o.root,
            plan.planSha256,
            plan.steps,
          );
          await publishRuntimeArtifact(
            o.root,
            "workspace-independent-binding-" + j.runId + ".json",
            JSON.stringify({
              schemaVersion: 1,
              kind: "workspace-independent-binding",
              parentRunId: journal.runId,
              runId: j.runId,
              ...binding,
            }) + "\n",
          );
          return j;
        },
      },
    ),
  );
  const parentReview = report.journalPersisted
    ? await readIndependentJournal(o.root, journal.runId)
    : null;
  const child = report.workspaceRunId
    ? await reviewIndependentWorkspace(
        o.root,
        o.project,
        report.workspaceRunId,
      ).catch(() => null)
    : null;
  const evidenceBound =
    !!parentReview &&
    !!child &&
    "ownedBefore" in report &&
    "ownedAfter" in report &&
    reconcileWorkspaceObservations(
      [
        {
          ownedBefore: report.ownedBefore ?? null,
          ownedAfter: report.ownedAfter ?? null,
        },
      ],
      [child],
    );
  const effective =
    report.result === "PASS" && !evidenceBound
      ? ("INCONCLUSIVE" as const)
      : report.result;
  const evidence = {
    schemaVersion: 1,
    kind: "workspace-independent-evidence",
    evidenceBound,
    report: { ...report, claimedResult: report.result, result: effective },
    parentReview,
    child,
  };
  let evidencePersisted = false;
  if (parentReview) {
    try {
      await publishRuntimeArtifact(
        o.root,
        "workspace-independent-evidence-" + journal.runId + ".json",
        JSON.stringify(evidence) + "\n",
      );
      evidencePersisted = true;
    } catch {}
  }
  return {
    ...evidence,
    evidencePersisted,
    report: {
      ...evidence.report,
      result:
        effective === "PASS" && !evidencePersisted
          ? ("INCONCLUSIVE" as const)
          : effective,
    },
  };
}

export async function executeOwnedWorkspace(o: Options) {
  return withOwnedRun(o.root, () => executeOwnedWorkspaceInternal(o));
}

export async function executeIndependentWorkspace(o: Options) {
  return withOwnedRun(o.root, () => executeIndependentWorkspaceInternal(o));
}
