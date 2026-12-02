import { createOfflinePlan } from "./rehearsal-analysis.js";
import { analyzeProject } from "./metadata-analysis.js";
import { bindExecutionManifest } from "../../core/src/execution-manifest.js";
import { hash } from "./runtime-preflight.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";

export async function executionManifest(
  root: string,
  projectFile: string,
  draft: string,
) {
  const first = await createOfflinePlan(root, projectFile, draft);
  const { project, report } = await analyzeProject(root, projectFile);
  const last = await createOfflinePlan(root, projectFile, draft);
  if (
    first.planSha256 !== last.planSha256 ||
    project.configSha256 !== last.plan.projectSha256 ||
    report.migrations.length !== last.plan.sources.length
  )
    throw new Error("MANIFEST_INPUT_CHANGED");
  for (const [i, m] of report.migrations.entries()) {
    const s = last.plan.sources[i]!;
    if (
      m.ordinal !== s.ordinal ||
      m.sha256 !== s.sha256 ||
      m.bytes !== s.bytes ||
      m.grammar.status !== s.status ||
      m.grammar.statements.length !== s.statementCount
    )
      throw new Error("MANIFEST_SOURCE_CHANGED");
  }
  const manifest = bindExecutionManifest({
    planSha256: last.planSha256,
    configSha256: last.plan.configSha256,
    projectSha256: last.plan.projectSha256,
    sources: report.migrations,
    blockers: last.plan.blockers,
  });
  return { manifest, manifestSha256: hash(JSON.stringify(manifest)) };
}
export async function revalidateExecutionManifest(
  root: string,
  projectFile: string,
  draft: string,
  expected: string,
) {
  sha256(expected);
  const value = await executionManifest(root, projectFile, draft);
  return {
    kind: "execution-manifest-revalidation" as const,
    manifestSha256: value.manifestSha256,
    matched: expected === value.manifestSha256,
    verdict: "BLOCKED" as const,
    executable: false as const,
  };
}
export async function executionManifestSummary(
  root: string,
  projectFile: string,
  draft: string,
) {
  const { manifest, manifestSha256 } = await executionManifest(
    root,
    projectFile,
    draft,
  );
  return {
    manifestSha256,
    planSha256: manifest.planSha256,
    files: manifest.sources.length,
    statements: manifest.totalStatements,
    unknownFiles: manifest.unknown,
    safety: manifest.safety.counts,
    blockers: manifest.blockerCount,
    verdict: manifest.verdict,
    executable: false as const,
  };
}
