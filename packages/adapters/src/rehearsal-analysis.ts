import { createHash } from "node:crypto";
import { analyzeProject } from "./metadata-analysis.js";
import { readLocalJson } from "./local-file.js";
import { buildOfflineEvidence } from "../../core/src/offline-evidence.js";
import { parseRehearsalConfig } from "../../core/src/rehearsal-contract.js";
import { generateSyntheticFixture } from "../../core/src/synthetic-fixture.js";
import { buildRehearsalDraft } from "../../core/src/rehearsal-plan.js";
const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export async function createOfflinePlan(
  root: string,
  projectFile: string,
  planFile: string,
) {
  const raw = await readLocalJson(root, planFile, 16384);
  const config = parseRehearsalConfig(raw.value),
    configSha256 = digest(raw.bytes);
  const { project, report } = await analyzeProject(root, projectFile);
  const fixtureSha256 = digest(
    JSON.stringify(generateSyntheticFixture(config.fixture)),
  );
  const current = await readLocalJson(root, planFile, 16384);
  if (digest(current.bytes) !== configSha256)
    throw new Error("PLAN_CONFIG_CHANGED");
  const plan = buildRehearsalDraft({
    config,
    configSha256,
    projectSha256: project.configSha256,
    fixtureSha256,
    evidence: buildOfflineEvidence(report),
  });
  return { plan, planSha256: digest(JSON.stringify(plan)) };
}
export async function planSummary(
  root: string,
  projectFile: string,
  planFile: string,
) {
  const { plan, planSha256 } = await createOfflinePlan(
    root,
    projectFile,
    planFile,
  );
  return {
    kind: plan.kind,
    planSha256,
    fixtureSha256: plan.fixtureSha256,
    version: plan.engine.version,
    files: plan.summary.files,
    statements: plan.summary.statements,
    critical: plan.summary.severity.critical,
    blockers: plan.blockers,
    fixtureRows: plan.expected.orders,
    runSeconds: plan.budgets.runSeconds,
    verdict: plan.verdict,
    executable: false as const,
  };
}
