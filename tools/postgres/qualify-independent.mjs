import { interactiveRelational } from "../../dist/packages/cli/src/relational-command.js";
import { withOwnedRun, verifyOwnedRun } from "../../dist/packages/adapters/src/owned-run.js";
import { ownershipRecorder } from "../../dist/packages/adapters/src/workspace-owned-recovery.js";
import { reviewIndependentWorkspace } from "../../dist/packages/adapters/src/workspace-runtime-store.js";
import { buildWorkspacePlan } from "../../dist/packages/adapters/src/workspace-plan.js";
import {
  createWorkspaceJournal,
  readWorkspaceJournal,
} from "../../dist/packages/adapters/src/workspace-journal-store.js";
import { publishRuntimeArtifact } from "../../dist/packages/adapters/src/runtime-journal-store.js";
// Explicit operator review only; never called by the extension or routine offline CI.
import { createInterface } from "node:readline/promises";
import { loadRuntimeConfig } from "../../dist/packages/adapters/src/runtime-preflight.js";
import { withLocalDocker } from "../../dist/packages/adapters/src/docker-local.js";
import { qualifyIndependentRecovery } from "../../dist/packages/adapters/src/independent-recovery.js";
import {
  createIndependentJournal,
  readIndependentJournal,
} from "../../dist/packages/adapters/src/independent-journal-store.js";
const [root, file, project, ...rest] = process.argv.slice(2);
if (
  !root ||
  !file ||
  rest.length ||
  !process.stdin.isTTY ||
  !process.stdout.isTTY
) {
  console.error(
    "Usage (interactive Linux only): node tools/postgres/qualify-independent.mjs ROOT DRAFT [WORKSPACE_CONFIG]",
  );
  process.exitCode = 2;
} else if (project) {
  process.exitCode = await interactiveRelational(["workspace-rehearse-independent", root, project, file]);
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout }),
    stop = new AbortController(),
    cancel = () => stop.abort();
  rl.on("SIGINT", cancel);
  process.on("SIGINT", cancel);
  try {
    await withOwnedRun(root, async () => {
    const { config, configSha256 } = await loadRuntimeConfig(root, file),
      journal = await createIndependentJournal(root),
      plan = project ? await buildWorkspacePlan(root, project) : null;
    const recordOwnership = await ownershipRecorder(root, journal.runId, configSha256);
    console.log(
      JSON.stringify({
        runId: journal.runId,
        scope: plan
          ? "two new owned containers; reviewed bounded workspace subset"
          : "two new owned containers; fixed synthetic fixture only",
      }),
    );
    const report = await withLocalDocker((run, _fixed, session) =>
      qualifyIndependentRecovery(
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
                  "Type the exact review SHA-256 to approve (or Enter to decline): ",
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
        {
          current: async () => {
            try {
              return (
                (await loadRuntimeConfig(root, file)).configSha256 ===
                  configSha256 &&
                (!plan ||
                  (await buildWorkspacePlan(root, project)).planSha256 ===
                    plan.planSha256)
              );
            } catch {
              return false;
            }
          },
          cancelled: () => stop.signal.aborted,
          ownershipCurrent: () => verifyOwnedRun(root),
        },
        journal.append,
        undefined,
        plan
          ? {
              plan,
              session,
              recordOwnership,
              open: async (binding) => {
                const j = await createWorkspaceJournal(
                  root,
                  plan.planSha256,
                  plan.steps,
                );
                await publishRuntimeArtifact(
                  root,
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
            }
          : undefined,
        recordOwnership,
      ),
    );
    console.log(JSON.stringify(report, null, 2));
    const parentReview = report.journalPersisted
      ? await readIndependentJournal(root, journal.runId)
      : null;
    if (parentReview) console.log(JSON.stringify(parentReview, null, 2));
    const child =
      plan && report.workspaceRunId
        ? await reviewIndependentWorkspace(root, project, report.workspaceRunId)
        : null;
    if (plan && parentReview)
      await publishRuntimeArtifact(
        root,
        "workspace-independent-evidence-" + journal.runId + ".json",
        JSON.stringify({
          schemaVersion: 1,
          kind: "workspace-independent-evidence",
          report,
          parentReview,
          child,
        }) + "\n",
      );
    process.exitCode = stop.signal.aborted
      ? 130
      : report.result === "PASS" &&
          report.journalPersisted &&
          (!plan ||
            (child?.claimedResult === "PASS" &&
              child.parentClean &&
              child.parentMatched &&
              child.snapshotsMatch))
        ? 0
        : 4;
    });
  } catch {
    console.error("INDEPENDENT_QUALIFICATION_BLOCKED");
    process.exitCode = 4;
  } finally {
    process.off("SIGINT", cancel);
    rl.close();
  }
}
