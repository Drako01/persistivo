import { withOwnedRun, verifyOwnedRun } from "./owned-run.js";
import { ownershipRecorder } from "./workspace-owned-recovery.js";
import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { splitRecoveryBudget } from "../../core/src/independent-recovery-contract.js";
import {
  readRuntimeEvidence,
  persistRuntimeEvidence,
} from "./runtime-evidence-store.js";
import { createRuntimeJournal, rootGuard } from "./runtime-journal-store.js";
import {
  createTypedExecutionJournal,
  readTypedExecutionJournal,
} from "./typed-execution-store.js";
import {
  createIndependentJournal,
  readIndependentJournal,
} from "./independent-journal-store.js";
import {
  qualifyRuntime,
  type Approve,
  type RuntimeGuard,
} from "./runtime-qualification.js";
import { qualifyIndependentRecovery } from "./independent-recovery.js";
import { typedProgramSha256 } from "./typed-migration-qualification.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import type { RuntimeConfig } from "../../core/src/runtime-contract.js";
import type { DockerCommand } from "./docker-local.js";
export function parseSuiteBinding(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "configSha256",
    "runtimeRunId",
    "typedRunId",
    "independentRunId",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "docker-qualification-suite")
    throw Error("INVALID_QUALIFICATION_SUITE");
  const ids = [r.runtimeRunId, r.typedRunId, r.independentRunId].map(
    runtimeRunId,
  );
  if (new Set(ids).size !== 3) throw Error("DUPLICATE_SUITE_RUN");
  return {
    schemaVersion: 1 as const,
    kind: "docker-qualification-suite" as const,
    configSha256: sha256(r.configSha256),
    runtimeRunId: ids[0]!,
    typedRunId: ids[1]!,
    independentRunId: ids[2]!,
  };
}
export async function reviewQualificationSuite(root: string, value: unknown) {
  const b = parseSuiteBinding(value),
    { selected, verify } = await rootGuard(root);
  const runtime = await readRuntimeEvidence(selected, b.runtimeRunId),
    typed = await readTypedExecutionJournal(selected, b.typedRunId),
    independent = await readIndependentJournal(selected, b.independentRunId);
  const checks = {
    configuration:
      runtime.configSha256 === b.configSha256 &&
      typed.binding.configSha256 === b.configSha256 &&
      independent.configSha256 === b.configSha256,
    parent:
      typed.binding.parentRunId === b.runtimeRunId &&
      typed.parent === "MATCHED",
    program: typed.binding.programSha256 === typedProgramSha256(),
    runtime:
      runtime.result === "PASS" &&
      !runtime.residual &&
      runtime.cleanup === "CLEANED" &&
      !runtime.cancelled &&
      runtime.counts.notRun === 0,
    typed:
      typed.claimedResult === "PASS" &&
      !typed.interrupted &&
      !typed.uncertain &&
      typed.completed === 6,
    independent:
      independent.claimedResult === "PASS" &&
      !independent.interrupted &&
      !independent.originResidual &&
      !independent.destinationResidual &&
      independent.snapshotsMatch,
  };
  await verify();
  return {
    kind: "qualification-suite-review" as const,
    bindingSha256: hash(JSON.stringify(b)),
    configSha256: b.configSha256,
    runtimeChainSha256: runtime.chainSha256,
    typedChainSha256: typed.chainSha256,
    independentChainSha256: independent.chainSha256,
    checks,
    claimsConsistent: Object.values(checks).every(Boolean),
    provenance: "local-unverified" as const,
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
export async function reviewQualificationSuiteFile(root: string, file: string) {
  const raw = await readLocalJson(root, file, 8192),
    review = await reviewQualificationSuite(root, raw.value);
  if (hash((await readLocalJson(root, file, 8192)).bytes) !== hash(raw.bytes))
    throw Error("SUITE_BINDING_CHANGED");
  return { ...review, inputSha256: hash(raw.bytes) };
}
// Same explicitly reviewed draft, separate fresh resource sets and four independent approvals.
async function qualifyDockerSuiteInternal(
  root: string,
  config: RuntimeConfig,
  configSha256: string,
  run: DockerCommand,
  approve: Approve,
  guard: RuntimeGuard,
) {
  sha256(configSha256);
  splitRecoveryBudget(config);
  const parent = await createRuntimeJournal(root);
  const runtime = await qualifyRuntime(
    run,
    config,
    configSha256,
    approve,
    guard,
    undefined,
    parent.append,
    {
      parentRunId: parent.runId,
      open: (b) => createTypedExecutionJournal(root, b),
    },
    undefined,
    undefined,
    process.platform === "linux"
      ? await ownershipRecorder(root, parent.runId, configSha256)
      : undefined,
  );
  if (runtime.journalPersisted)
    await persistRuntimeEvidence(root, parent.runId, runtime);
  if (
    runtime.result !== "PASS" ||
    !runtime.journalPersisted ||
    !runtime.typedRunId ||
    !runtime.typedResult?.journalPersisted ||
    guard.cancelled() ||
    !(await guard.current())
  )
    return {
      kind: "docker-suite-result" as const,
      stage: "runtime" as const,
      result: "BLOCKED" as const,
      runtimeRunId: parent.runId,
      typedRunId: runtime.typedRunId,
      independentRunId: null,
      binding: null,
      review: null,
    };
  const j = await createIndependentJournal(root);
  const independent = await qualifyIndependentRecovery(
    run,
    config,
    configSha256,
    approve,
    guard,
    j.append,
    undefined,
    undefined,
    process.platform === "linux"
      ? await ownershipRecorder(root, j.runId, configSha256)
      : undefined,
  );
  if (!independent.journalPersisted || independent.result !== "PASS")
    return {
      kind: "docker-suite-result" as const,
      stage: "independent" as const,
      result: "BLOCKED" as const,
      runtimeRunId: parent.runId,
      typedRunId: runtime.typedRunId,
      independentRunId: j.runId,
      binding: null,
      review: null,
    };
  const binding = parseSuiteBinding({
    schemaVersion: 1,
    kind: "docker-qualification-suite",
    configSha256,
    runtimeRunId: parent.runId,
    typedRunId: runtime.typedRunId,
    independentRunId: j.runId,
  });
  const review = await reviewQualificationSuite(root, binding);
  return {
    kind: "docker-suite-result" as const,
    stage: "complete" as const,
    result:
      review.claimsConsistent && !guard.cancelled() && (await guard.current())
        ? ("PASS" as const)
        : ("BLOCKED" as const),
    runtimeRunId: parent.runId,
    typedRunId: runtime.typedRunId,
    independentRunId: j.runId,
    binding,
    review,
  };
}

export async function qualifyDockerSuite(
  ...args: Parameters<typeof qualifyDockerSuiteInternal>
) {
  const [root, config, digest, run, approve, guard] = args;
  return withOwnedRun(root, () =>
    qualifyDockerSuiteInternal(root, config, digest, run, approve, {
      ...guard,
      ownershipCurrent: () => verifyOwnedRun(root),
    }),
  );
}
