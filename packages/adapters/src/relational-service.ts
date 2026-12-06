import { verifyM4Dependencies } from "./m4-dependencies.js";
import type { RuntimeObserver } from "./operation-progress.js";
import { createHash } from "node:crypto";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { compileRelationalPlan } from "../../core/src/relational-plan.js";
import {
  persistRelationalEvidence,
  readRelationalEvidence,
} from "./relational-evidence.js";
import { resolveOperationalEngine } from "./engine-operational-adapter.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import type { Approve } from "./runtime-qualification.js";
import { localPath } from "./local-path.js";
export async function inspectRelationalPlan(
  root: string,
  file: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENGINE_CONFIG_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, file, 262144),
    plan = compileRelationalPlan(raw.value),
    sourceSha256 = createHash("sha256").update(raw.bytes).digest("hex");
  if (
    resolveEngine(plan.engine).describe(plan.version).versionStatus !==
    "candidate"
  )
    throw Error("RELATIONAL_VERSION_UNSUPPORTED");
  await verifyM4Dependencies(guard.selected, plan, sourceSha256);
  await guard.verify();
  if (
    !(await readLocalJson(guard.selected, file, 262144)).bytes.equals(raw.bytes)
  )
    throw Error("ENGINE_CONFIG_CHANGED");
  await guard.verify();
  return {
    sourceSha256,
    plan,
    executable: false as const,
    release: "INCONCLUSIVE" as const,
  };
}
export async function rehearseRelational(
  root: string,
  file: string,
  imageDigest: string | undefined,
  approve: Approve,
  signal?: AbortSignal,
  observer?: RuntimeObserver,
) {
  const { plan, sourceSha256 } = await inspectRelationalPlan(root, file);
  const report = await resolveOperationalEngine(plan.engine).rehearse({
    root,
    file,
    imageDigest,
    approve,
    signal,
    plan,
    sourceSha256,
    observer,
  });
  let evidencePersisted = false;
  let recoveryApprovalSha256: string | null = null;
  let backupTransfer: Awaited<
    ReturnType<typeof readRelationalEvidence>
  >["backupTransfer"] = null;
  let checkTrace: Awaited<
    ReturnType<typeof readRelationalEvidence>
  >["checkTrace"] = [];
  let planBinding:
    | Awaited<ReturnType<typeof readRelationalEvidence>>["planBinding"]
    | null = null;
  let sourceTrace: Awaited<
    ReturnType<typeof readRelationalEvidence>
  >["sourceTrace"] = [];
  let rejectionProbes: Awaited<
    ReturnType<typeof readRelationalEvidence>
  >["rejectionProbes"] = [];
  let rehearsalSnapshots: Awaited<
    ReturnType<typeof readRelationalEvidence>
  >["rehearsalSnapshots"] = [];
  if (report.journalPersisted) {
    try {
      await persistRelationalEvidence(root, report);
      const evidence = await readRelationalEvidence(root, report.runId);
      rehearsalSnapshots = evidence.rehearsalSnapshots;
      planBinding = evidence.planBinding;
      sourceTrace = evidence.sourceTrace;
      rejectionProbes = evidence.rejectionProbes;
      checkTrace = evidence.checkTrace;
      recoveryApprovalSha256 = evidence.recoveryApprovalSha256;
      backupTransfer = evidence.backupTransfer;
      evidencePersisted = true;
    } catch {}
  }
  return {
    ...report,
    evidencePersisted,
    planBinding,
    sourceTrace,
    rejectionProbes,
    rehearsalSnapshots,
    checkTrace,
    recoveryApprovalSha256,
    backupTransfer,
    result:
      report.result === "PASS" && !evidencePersisted
        ? ("INCONCLUSIVE" as const)
        : report.result,
  };
}
