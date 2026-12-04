import {
  exactRecord,
  sha256,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { hash } from "./runtime-preflight.js";
import { publishRuntimeArtifact } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import type { Approve } from "./runtime-qualification.js";

type Binding = {
  runId: string;
  planSha256: string;
  sourceSha256: string;
  targetSha256: string;
  parentExecutionSha256: string;
  baselineSha256: string;
  originSha256: string;
  destinationSha256: string;
};
const keys = [
  "runId",
  "planSha256",
  "sourceSha256",
  "targetSha256",
  "parentExecutionSha256",
  "baselineSha256",
  "originSha256",
  "destinationSha256",
];
const file = (id: string) =>
  "m4-restore-approval-" + runtimeRunId(id) + ".json";
function binding(value: unknown): Binding {
  const r = exactRecord(value, keys);
  const out = {
    runId: runtimeRunId(r.runId),
    planSha256: sha256(r.planSha256),
    sourceSha256: sha256(r.sourceSha256),
    targetSha256: sha256(r.targetSha256),
    parentExecutionSha256: sha256(r.parentExecutionSha256),
    baselineSha256: sha256(r.baselineSha256),
    originSha256: sha256(r.originSha256),
    destinationSha256: sha256(r.destinationSha256),
  };
  if (out.originSha256 === out.destinationSha256)
    throw Error("M4_RESTORE_TARGET_REUSED");
  return out;
}
export async function approveIndependentRestore(
  root: string,
  input: Binding,
  approve: Approve,
  active: () => Promise<void>,
  deadline = Number.MAX_SAFE_INTEGER,
) {
  const bound = binding(input);
  await active();
  const expiresAt = Math.min(Date.now() + 60000, deadline);
  if (Date.now() >= expiresAt) throw Error("M4_RESTORE_APPROVAL_STALE");
  const details = { ...bound, operation: "independent-restore", expiresAt };
  const digest = hash(JSON.stringify(details));
  if (!(await approve({ phase: "execute", details, digest, expiresAt })))
    throw Error("M4_RESTORE_APPROVAL_DENIED");
  await active();
  const approvedAt = Date.now();
  if (approvedAt >= expiresAt || hash(JSON.stringify(details)) !== digest)
    throw Error("M4_RESTORE_APPROVAL_STALE");
  const receipt = await publishRuntimeArtifact(
    root,
    file(bound.runId),
    JSON.stringify({
      schemaVersion: 1,
      kind: "m4-restore-approval",
      binding: bound,
      reviewSha256: digest,
      approvedAt,
      expiresAt,
    }) + "\n",
  );
  await active();
  if (Date.now() >= expiresAt) throw Error("M4_RESTORE_APPROVAL_STALE");
  return receipt;
}
export async function reviewIndependentRestore(
  root: string,
  id: string,
  artifactSha256: string,
  expected: {
    planSha256: string;
    sourceSha256: string;
    targetSha256: string | null;
    executionSha256: string | null;
  },
) {
  const raw = await readLocalJson(root, file(id), 8192);
  if (hash(raw.bytes) !== artifactSha256)
    throw Error("M4_RESTORE_RECEIPT_CHANGED");
  const r = exactRecord(raw.value, [
    "schemaVersion",
    "kind",
    "binding",
    "reviewSha256",
    "approvedAt",
    "expiresAt",
  ]);
  const b = binding(r.binding);
  const approvedAt = boundedInteger(r.approvedAt, 0, Number.MAX_SAFE_INTEGER);
  const expiresAt = boundedInteger(
    r.expiresAt,
    approvedAt,
    Number.MAX_SAFE_INTEGER,
  );
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "m4-restore-approval" ||
    expiresAt - approvedAt > 60000 ||
    b.runId !== id ||
    b.planSha256 !== expected.planSha256 ||
    b.sourceSha256 !== expected.sourceSha256 ||
    b.targetSha256 !== expected.targetSha256 ||
    b.parentExecutionSha256 !== expected.executionSha256 ||
    sha256(r.reviewSha256) !==
      hash(
        JSON.stringify({ ...b, operation: "independent-restore", expiresAt }),
      )
  )
    throw Error("M4_RESTORE_RECEIPT_UNBOUND");
  return b;
}
