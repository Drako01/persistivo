import { reviewCleanupAttempts } from "./cleanup-attempt.js";

type Parent = { runId: string | null; chainSha256: string | null };

/** Observations remain separate from the original journal and grant no authority. */
export async function attachCleanupReview<T extends Parent>(
  root: string,
  parent: T,
) {
  try {
    if (!parent.runId || !parent.chainSha256)
      throw Error("CLEANUP_PARENT_MISSING");
    const attempts = await reviewCleanupAttempts(root, parent.runId);
    const matches = attempts.filter(
      (a) => a.parentChainSha256 === parent.chainSha256,
    );
    return {
      ...parent,
      cleanupAttempts: matches,
      cleanupReviewStatus:
        attempts.length !== matches.length
          ? ("UNBOUND" as const)
          : matches.length
            ? ("BOUND" as const)
            : ("NONE" as const),
      cleanupAuthorized: false as const,
      resumeAuthorized: false as const,
    };
  } catch {
    return {
      ...parent,
      cleanupAttempts: null,
      cleanupReviewStatus: "CORRUPT" as const,
      cleanupAuthorized: false as const,
      resumeAuthorized: false as const,
    };
  }
}
