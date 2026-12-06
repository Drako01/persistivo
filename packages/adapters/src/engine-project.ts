import { findingTargets, type FindingTarget } from "./finding-targets.js";
import {
  parseStaticReviewConfig,
  readStaticReviewEvidence,
  reviewDeclaredLedger,
  appendStaticReviewSources,
  staticReviewFilename,
  verifyStaticReviewFiles,
} from "./static-review-evidence.js";
import { createHash } from "node:crypto";
import { resolveEngine } from "../../core/src/engine-registry.js";
import { readEngineDirectoryReview } from "./engine-analysis.js";
import { reviewStaticPolicy } from "./static-review-policy.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { localPath } from "./local-path.js";
const hash = (v: Buffer) => createHash("sha256").update(v).digest("hex");
export async function analyzeEngineProject(
  root: string,
  file: string,
  waiver?: string,
  onSources?: (targets: readonly (FindingTarget | null)[]) => void,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENGINE_CONFIG_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, file, 16384),
    {
      project: r,
      evidence: selection,
      policy: configuredPolicy,
    } = parseStaticReviewConfig(raw.value);
  if (selection) {
    if (configuredPolicy && waiver !== undefined && waiver !== configuredPolicy)
      throw Error("ENGINE_POLICY_BINDING");
    if (waiver !== undefined) staticReviewFilename(waiver);
    verifyStaticReviewFiles(file, selection, configuredPolicy ?? waiver);
  }
  const profile = resolveEngine(r.engine).describe(r.version);
  const { report, verify } = await readEngineDirectoryReview(
    guard.selected,
    r.engine,
    r.version,
    r.directory,
    guard,
  );
  if (
    hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("ENGINE_CONFIG_CHANGED");
  const integrated = selection
    ? await readStaticReviewEvidence(guard, r, selection, (input) =>
        reviewDeclaredLedger(r, report.migrations, input),
      )
    : null;
  const {
    policy,
    staticGate: policyGate,
    verifyPolicy,
  } = await reviewStaticPolicy(
    guard,
    profile,
    hash(raw.bytes),
    report.migrations,
    profile.versionStatus !== "candidate" ||
      report.duplicates.length > 0 ||
      report.gaps.length > 0 ||
      report.dependencies.order === null ||
      report.migrations.length === 0 ||
      report.migrations.some(
        (m) =>
          m.inspection.status !== "partial" ||
          m.inspection.statements.length === 0,
      ),
    configuredPolicy ?? waiver,
    selection
      ? hash(Buffer.from(JSON.stringify([file, r, selection])))
      : hash(raw.bytes),
    integrated !== null,
  );
  const sources = appendStaticReviewSources(
    findingTargets({ report }),
    integrated?.snapshots ?? [],
  );
  const staticGate = {
    ...policyGate,
    dependencies: report.dependencies,
    ...(integrated
      ? {
          integrated: {
            ...integrated.evidence,
            driftSources: sources.driftSources,
          },
          policyVerdict: policyGate.verdict,
          verdict: policyGate.verdict === "FAIL" ? "FAIL" : "INCONCLUSIVE",
        }
      : {}),
  };
  await verify();
  await verifyPolicy();
  if (
    hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("ENGINE_CONFIG_CHANGED");
  await integrated?.verify();
  await verify();
  await guard.verify();
  onSources?.(sources.targets);
  return {
    configSha256: hash(raw.bytes),
    report,
    policy,
    staticGate,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
