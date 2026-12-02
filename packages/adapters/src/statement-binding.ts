import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import {
  readRuntimeJournal,
  rootGuard,
  publishRuntimeArtifact,
} from "./runtime-journal-store.js";
import {
  createStatementJournal,
  readStatementJournal,
} from "./statement-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { statementProgram } from "./statement-program.js";
export type StatementBinding = {
  parentRunId: string;
  configSha256: string;
  targetSha256: string;
  executionSha256: string;
  planSha256: string;
};
export function parseStatementBinding(value: unknown): StatementBinding {
  const r = exactRecord(value, [
    "parentRunId",
    "configSha256",
    "targetSha256",
    "executionSha256",
    "planSha256",
  ]);
  return {
    parentRunId: runtimeRunId(r.parentRunId),
    configSha256: sha256(r.configSha256),
    targetSha256: sha256(r.targetSha256),
    executionSha256: sha256(r.executionSha256),
    planSha256: sha256(r.planSha256),
  };
}
const filename = (id: string) =>
  "statement-binding-" + runtimeRunId(id) + ".json";
export function parseBoundStatement(value: unknown) {
  const r = exactRecord(value, ["schemaVersion", "kind", "runId", "binding"]);
  if (r.schemaVersion !== 1 || r.kind !== "bound-statement-journal")
    throw Error("INVALID_STATEMENT_BINDING");
  const runId = runtimeRunId(r.runId),
    binding = parseStatementBinding(r.binding);
  if (runId === binding.parentRunId) throw Error("INVALID_STATEMENT_BINDING");
  return {
    schemaVersion: 1 as const,
    kind: "bound-statement-journal" as const,
    runId,
    binding,
  };
}
export async function createBoundStatementJournal(
  root: string,
  input: StatementBinding,
) {
  const { selected, verify } = await rootGuard(root),
    binding = parseStatementBinding(input);
  if (binding.planSha256 !== statementProgram().planSha256)
    throw Error("STATEMENT_PLAN_MISMATCH");
  const parent = await readRuntimeJournal(selected, binding.parentRunId);
  if (
    !parent.interrupted ||
    parent.lastPhase !== "backup-verify" ||
    parent.configSha256 !== binding.configSha256 ||
    parent.targetSha256 !== binding.targetSha256 ||
    parent.executionSha256 !== binding.executionSha256
  )
    throw Error("STATEMENT_PARENT_MISMATCH");
  const j = await createStatementJournal(selected),
    record = parseBoundStatement({
      schemaVersion: 1,
      kind: "bound-statement-journal",
      runId: j.runId,
      binding,
    });
  await verify();
  await publishRuntimeArtifact(
    selected,
    filename(j.runId),
    JSON.stringify(record) + "\n",
  );
  await verify();
  return j;
}
export async function readBoundStatementJournal(root: string, id: string) {
  const runId = runtimeRunId(id),
    { selected, verify } = await rootGuard(root),
    raw = await readLocalJson(selected, filename(runId), 8192),
    record = parseBoundStatement(raw.value);
  if (record.runId !== runId) throw Error("STATEMENT_RUN_MISMATCH");
  const review = await readStatementJournal(selected, runId),
    p = await readRuntimeJournal(selected, record.binding.parentRunId);
  const b = record.binding;
  const parentMatched =
    b.planSha256 === review.planSha256 &&
    b.configSha256 === p.configSha256 &&
    b.targetSha256 === p.targetSha256 &&
    b.executionSha256 === p.executionSha256;
  const parentClean =
    parentMatched &&
    !p.interrupted &&
    !p.residual &&
    p.claimedResult === "PASS" &&
    p.claimedCleanup === "CLEANED";
  if (
    hash((await readLocalJson(selected, filename(runId), 8192)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("STATEMENT_BINDING_CHANGED");
  await verify();
  return {
    ...review,
    kind: "bound-statement-review" as const,
    bindingSha256: hash(raw.bytes),
    parentChainSha256: p.chainSha256,
    configSha256: b.configSha256,
    parentMatched,
    parentClean,
    claimsConsistent: parentClean && review.claimedResult === "PASS",
    release: "INCONCLUSIVE" as const,
  };
}
