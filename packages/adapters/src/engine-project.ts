import {
  parseStaticReviewConfig,
  readStaticReviewEvidence,
} from "./static-review-evidence.js";
import { createHash } from "node:crypto";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import {
  parseWaiverPolicy,
  evaluateWaiverPolicy,
} from "../../core/src/waiver-contract.js";
import { readEngineDirectoryReview } from "./engine-analysis.js";
import { evaluatePolicy } from "../../core/src/risk-policy.js";
import {
  evaluateStaticGate,
  type StaticGateMode,
} from "../../core/src/static-policy-gate.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
const hash = (v: Buffer) => createHash("sha256").update(v).digest("hex");
const policyBytes = 2 * 1024 * 1024;
export async function analyzeEngineProject(
  root: string,
  file: string,
  waiver?: string,
) {
  const guard = await rootGuard(root),
    raw = await readLocalJson(guard.selected, file, 16384),
    { project: r, evidence: selection } = parseStaticReviewConfig(raw.value);
  const profile = resolveEngine(r.engine).describe(r.version);
  const { report, verify } = await readEngineDirectoryReview(
    guard.selected,
    r.engine,
    r.version,
    r.directory,
  );
  if (
    hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("ENGINE_CONFIG_CHANGED");
  const integrated = selection
    ? await readStaticReviewEvidence(guard, r, selection, report.migrations)
    : null;
  const evaluatedAt = new Date().toISOString();
  let policy = null;
  let mode: StaticGateMode = "strict",
    baseline: unknown = null;
  const sources = report.migrations.flatMap((m) =>
    m.findings.map((finding) => ({
      finding,
      ordinal: m.ordinal,
      relativePath: m.relativePath,
    })),
  );
  const findings = sources.map((s) => s.finding);
  let waivers: ReturnType<typeof parseWaiverPolicy>["waivers"] = [];
  if (waiver !== undefined) {
    const data = await readLocalJson(guard.selected, waiver, policyBytes);
    const extended =
      !!data.value &&
      typeof data.value === "object" &&
      Object.hasOwn(data.value, "mode");
    const v = exactRecord(data.value, [
      "schemaVersion",
      "engine",
      "version",
      "policy",
      ...(extended ? ["mode", "baseline"] : []),
    ]);
    if (
      v.schemaVersion !== (extended ? 2 : 1) ||
      v.engine !== profile.family ||
      v.version !== profile.version
    )
      throw Error("ENGINE_POLICY_BINDING");
    if (extended) {
      if (v.mode !== "strict" && v.mode !== "regression-only")
        throw Error("ENGINE_POLICY_MODE");
      mode = v.mode;
      baseline = v.baseline;
      if (mode === "strict" && baseline !== null)
        throw Error("ENGINE_POLICY_BASELINE");
    }
    const parsed = parseWaiverPolicy(v.policy);
    waivers = parsed.waivers;
    policy = {
      ...evaluateWaiverPolicy(findings, parsed, evaluatedAt),
      policySha256: hash(data.bytes),
    };
    if (
      hash((await readLocalJson(guard.selected, waiver, policyBytes)).bytes) !==
      hash(data.bytes)
    )
      throw Error("ENGINE_POLICY_CHANGED");
  }
  const decision = evaluatePolicy(findings, waivers, evaluatedAt);
  const gateFindings = decision.decisions.map(({ finding: f, waived }, i) => ({
    key: hash(
      Buffer.from(
        JSON.stringify([
          sources[i]!.ordinal,
          sources[i]!.relativePath,
          f.ruleVersion,
          f.id,
          f.severity,
          f.rationale,
          f.sourceHash,
          f.span.start,
          f.span.end,
        ]),
      ),
    ),
    severity: f.severity,
    waived,
    nonWaivable:
      !f.waivable || f.id === "SQL-UNKNOWN" || f.id.startsWith("SEC-"),
  }));
  const decisionGate = evaluateStaticGate(
    mode,
    hash(Buffer.from(JSON.stringify([guard.selected, hash(raw.bytes)]))),
    gateFindings,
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
    baseline,
  );
  // Bind the gate to the exact ordered source identities and policy bytes.
  // The clock is relevant only for policies containing time-bound exceptions.
  const staticGate = {
    ...decisionGate,
    configSha256: hash(raw.bytes),
    sourceSetSha256: hash(
      Buffer.from(
        JSON.stringify(
          report.migrations.map((m) => [m.ordinal, m.relativePath, m.sha256]),
        ),
      ),
    ),
    policySha256: policy?.policySha256 ?? null,
    ...(policy ? { evaluatedAt } : {}),
    ...(integrated
      ? {
          integrated: integrated.evidence,
          policyVerdict: decisionGate.verdict,
          verdict: decisionGate.verdict === "FAIL" ? "FAIL" : "INCONCLUSIVE",
        }
      : {}),
  };
  await verify();
  if (
    waiver !== undefined &&
    policy &&
    hash((await readLocalJson(guard.selected, waiver, policyBytes)).bytes) !==
      policy.policySha256
  )
    throw Error("ENGINE_POLICY_CHANGED");
  if (
    hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("ENGINE_CONFIG_CHANGED");
  await integrated?.verify();
  await verify();
  await guard.verify();
  return {
    configSha256: hash(raw.bytes),
    report,
    policy,
    staticGate,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
