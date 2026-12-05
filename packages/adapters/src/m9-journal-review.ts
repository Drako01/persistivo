import { rootGuard } from "./runtime-journal-store.js";
import { reviewM9Journal } from "./m9-journal.js";
import { reviewCleanupAttempts } from "./cleanup-attempt.js";

/** A recovery attempt is an independent, unverified observation, not a
 * rewrite of the original rehearsal result and never a cleanup authorization. */
export async function reviewM9JournalWithRecovery(
  root: string,
  family: unknown,
  runId: unknown,
  planFile?: string,
  current: () => boolean = () => true,
) {
  const guard = await rootGuard(root);
  const parent = await reviewM9Journal(
    guard.selected,
    family,
    runId,
    planFile,
    current,
    guard,
  );
  let status: "NONE" | "BOUND" | "UNBOUND" | "CORRUPT" = "NONE";
  let cleanupAttempts: Awaited<ReturnType<typeof reviewCleanupAttempts>> | null;
  try {
    const attempts = await reviewCleanupAttempts(
      guard.selected,
      parent.runId,
      current,
      guard,
    );
    cleanupAttempts = attempts.filter(
      (a) => a.parentChainSha256 === parent.chainSha256,
    );
    status =
      attempts.length !== cleanupAttempts.length
        ? "UNBOUND"
        : cleanupAttempts.length
          ? "BOUND"
          : "NONE";
  } catch {
    if (!current()) throw Error("M9_JOURNAL_CANCELLED");
    await guard.verify();
    cleanupAttempts = null;
    status = "CORRUPT";
  }
  const again = await reviewM9Journal(
    guard.selected,
    family,
    runId,
    planFile,
    current,
    guard,
  );
  if (again.chainSha256 !== parent.chainSha256)
    throw Error("M9_JOURNAL_CHANGED");
  const exactTargetObservedAbsent =
    parent.targetSha256 !== null &&
    cleanupAttempts?.some(
      (a) =>
        a.completed &&
        !a.pending &&
        !a.uncertain &&
        a.observations.length === 1 &&
        a.observations.some(
          (o) =>
            o.action === "container" &&
            o.targetSha256 === parent.targetSha256 &&
            o.outcome === "ABSENT",
        ),
    ) === true;
  return {
    ...parent,
    cleanupAttempts,
    cleanupReviewStatus: status,
    recoveryObservation: exactTargetObservedAbsent
      ? "DECLARED_ABSENT"
      : "UNKNOWN",
    cleanupAuthorized: false as const,
    resumeAuthorized: false as const,
  };
}
