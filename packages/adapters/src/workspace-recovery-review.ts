import { workspaceDurability } from "../../core/src/workspace-sql.js";
import { buildWorkspacePlan } from "./workspace-plan.js";
import { readWorkspaceJournal } from "./workspace-journal-store.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";

/** Offline evidence review only. No target connection or authorization to resume. */
export async function reviewWorkspaceRun(
  root: string,
  config: string,
  run: string,
) {
  const id = runtimeRunId(run);
  const plan = await buildWorkspacePlan(root, config);
  const journal = await readWorkspaceJournal(
    root,
    id,
    plan.planSha256,
    plan.steps,
  );
  const current = await buildWorkspacePlan(root, config);
  if (current.planSha256 !== plan.planSha256)
    throw Error("WORKSPACE_PLAN_CHANGED");
  const recovery =
    journal.pending || journal.unknown
      ? "INSPECT_OWNED_TARGET"
      : journal.failed
        ? "REVIEW_FAILURE"
        : journal.interrupted
          ? "INSPECT_INCOMPLETE_RUN"
          : "VERIFY_FINAL_STATE";
  return {
    ...journal,
    recovery,
    commitAcknowledged: journal.completed === plan.steps.length,
    ...workspaceDurability(
      plan.steps.map((s) => s.sql),
      journal.completed,
      journal.pending || journal.unknown,
      journal.failed,
    ),
    targetVerified: false,
    resumeAuthorized: false as const,
    executable: false as const,
  };
}
