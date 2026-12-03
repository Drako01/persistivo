import { ownershipRecorder } from "../../dist/packages/adapters/src/workspace-owned-recovery.js";
// Interactive Linux-only operator rehearsal. No source connections, image pulls or arbitrary SQL.
import { createInterface } from "node:readline/promises";
import {
  buildWorkspacePlan,
  buildWorkspaceRecovery,
} from "../../dist/packages/adapters/src/workspace-plan.js";
import { loadRuntimeConfig } from "../../dist/packages/adapters/src/runtime-preflight.js";
import { withLocalDocker } from "../../dist/packages/adapters/src/docker-local.js";
import {
  createRuntimeJournal,
  publishRuntimeArtifact,
} from "../../dist/packages/adapters/src/runtime-journal-store.js";
import {
  bindWorkspaceRuntime,
  reviewBoundWorkspace,
} from "../../dist/packages/adapters/src/workspace-runtime-store.js";
import { qualifyRuntime } from "../../dist/packages/adapters/src/runtime-qualification.js";
const [root, project, draft, selection, ...extra] = process.argv.slice(2);
if (
  !root ||
  !project ||
  !draft ||
  extra.length ||
  !process.stdin.isTTY ||
  !process.stdout.isTTY
) {
  console.error(
    "Usage (interactive Linux only): node tools/postgres/rehearse-workspace-docker.mjs ROOT CONFIG DRAFT [RECOVERY_SELECTION]",
  );
  process.exitCode = 2;
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout }),
    stop = new AbortController(),
    cancel = () => stop.abort();
  rl.on("SIGINT", cancel);
  process.on("SIGINT", cancel);
  try {
    const recovery = selection
        ? await buildWorkspaceRecovery(root, project, selection)
        : undefined,
      plan = recovery?.up ?? (await buildWorkspacePlan(root, project)),
      { config, configSha256 } = await loadRuntimeConfig(root, draft),
      parent = await createRuntimeJournal(root);
    const recordOwnership = await ownershipRecorder(
      root,
      parent.runId,
      configSha256,
    );
    const current = async () => {
      try {
        const now = selection
          ? await buildWorkspaceRecovery(root, project, selection)
          : undefined;
        return (
          (now?.up ?? (await buildWorkspacePlan(root, project))).planSha256 ===
            plan.planSha256 &&
          (!recovery ||
            (now?.down.planSha256 === recovery.down.planSha256 &&
              now?.forward.planSha256 === recovery.forward.planSha256 &&
              now?.selectionSha256 === recovery.selectionSha256)) &&
          (await loadRuntimeConfig(root, draft)).configSha256 === configSha256
        );
      } catch {
        return false;
      }
    };
    console.log(
      JSON.stringify({
        parentRunId: parent.runId,
        planSha256: plan.planSha256,
      }),
    );
    const report = await withLocalDocker((run, _fixed, session) =>
      qualifyRuntime(
        run,
        config,
        configSha256,
        async (review) => {
          console.log(JSON.stringify(review, null, 2));
          const ms = review.expiresAt - Date.now();
          if (ms <= 0 || stop.signal.aborted) return false;
          try {
            return (
              (
                await rl.question(
                  "Type the exact review SHA-256 to approve: ",
                  {
                    signal: AbortSignal.any([
                      stop.signal,
                      AbortSignal.timeout(ms),
                    ]),
                  },
                )
              ).trim() === review.digest
            );
          } catch {
            return false;
          }
        },
        { current, cancelled: () => stop.signal.aborted },
        undefined,
        parent.append,
        undefined,
        undefined,
        {
          plan,
          recovery,
          session,
          current,
          recordOwnership,
          open: async (b, stage) => {
            const j = await bindWorkspaceRuntime(root, parent.runId, stage, b);
            console.log(JSON.stringify({ workspaceRunId: j.runId }));
            return j;
          },
        },
      ),
    );
    const review = report.workspaceResult
      ? await reviewBoundWorkspace(
          root,
          plan,
          report.workspaceResult.runId,
        ).catch(() => null)
      : null;
    const recoveryReviews = await Promise.all(
      (report.workspaceResult?.recovery ?? []).map((x) =>
        reviewBoundWorkspace(
          root,
          x.stage === "down" ? recovery.down : recovery.forward,
          x.runId,
        ).catch(() => null),
      ),
    );
    if (report.journalPersisted)
      await publishRuntimeArtifact(
        root,
        "workspace-evidence-" + parent.runId + ".json",
        JSON.stringify({
          schemaVersion: 1,
          kind: "workspace-runtime-evidence",
          parentRunId: parent.runId,
          report,
          review,
          recoveryReviews,
        }) + "\n",
      );
    console.log(JSON.stringify({ report, review, recoveryReviews }, null, 2));
    process.exitCode = stop.signal.aborted
      ? 130
      : report.result === "PASS" &&
          review?.parentClean &&
          review.claimedResult === "PASS" &&
          (!recovery ||
            (recoveryReviews.length === 2 &&
              recoveryReviews.every(
                (r) => r?.parentClean && r.claimedResult === "PASS",
              )))
        ? 0
        : 4;
  } catch {
    console.error("WORKSPACE_DOCKER_REHEARSAL_BLOCKED");
    process.exitCode = 4;
  } finally {
    process.off("SIGINT", cancel);
    rl.close();
  }
}
