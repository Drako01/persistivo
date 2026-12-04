import { exactRecord, sha256 } from "./rehearsal-contract.js";
import { runtimeRunId } from "./runtime-journal.js";

export function parseWorkspaceCompensation(value: unknown) {
  const r = exactRecord(value, [
    "project",
    "runId",
    "parentRunId",
    "sourceSha256",
    "planSha256",
    "evidenceSha256",
    "checkpoint",
    "snapshotSha256",
  ]);
  if (
    typeof r.project !== "string" ||
    !/^[a-zA-Z0-9_-]{1,80}\.json$/.test(r.project) ||
    typeof r.checkpoint !== "string" ||
    !/^[a-z][a-z0-9_]{0,23}$/.test(r.checkpoint)
  )
    throw Error("M4_PG_COMPENSATION_SHAPE");
  const runId = runtimeRunId(r.runId),
    parentRunId = runtimeRunId(r.parentRunId);
  if (runId === parentRunId) throw Error("M4_PG_COMPENSATION_SHAPE");
  return {
    project: r.project,
    runId,
    parentRunId,
    sourceSha256: sha256(r.sourceSha256),
    planSha256: sha256(r.planSha256),
    evidenceSha256: sha256(r.evidenceSha256),
    checkpoint: r.checkpoint,
    snapshotSha256: sha256(r.snapshotSha256),
  };
}
export type WorkspaceCompensation = ReturnType<
  typeof parseWorkspaceCompensation
>;
