import { createHash } from "node:crypto";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import {
  parseWaiverPolicy,
  evaluateWaiverPolicy,
} from "../../core/src/waiver-contract.js";
import { evaluatePolicy } from "../../core/src/risk-policy.js";
import {
  evaluateStaticGate,
  type StaticGateMode,
} from "../../core/src/static-policy-gate.js";
import { readLocalJson } from "./local-file.js";
import type { rootGuard } from "./runtime-journal-store.js";
import { riskConfidence, type Finding } from "../../core/src/risk-rules.js";
import {
  riskAlternatives,
  riskGuidance,
} from "../../core/src/risk-guidance.js";
const hash = (v: Buffer) => createHash("sha256").update(v).digest("hex");
const policyBytes = 2 * 1024 * 1024;

type Migration = {
  ordinal: number;
  relativePath: string;
  sha256: string;
  findings: readonly Finding[];
};

export async function reviewStaticPolicy(
  guard: Awaited<ReturnType<typeof rootGuard>>,
  profile: { family: string; version: string },
  configSha256: string,
  migrations: readonly Migration[],
  incomplete: boolean,
  waiver?: string,
  scopeConfigSha256 = configSha256,
  requireScopedWaivers = false,
) {
  const evaluatedAt = new Date().toISOString();
  const scopeSha256 = hash(
    Buffer.from(JSON.stringify([guard.selected, scopeConfigSha256])),
  );
  let policy = null;
  let mode: StaticGateMode = "strict",
    baseline: unknown = null;
  const sources = migrations.flatMap((m) =>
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
    const scoped =
      !!data.value &&
      typeof data.value === "object" &&
      (data.value as { schemaVersion?: unknown }).schemaVersion === 3;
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
      ...(scoped ? ["scopeSha256"] : []),
    ]);
    if (
      v.schemaVersion !== (scoped ? 3 : extended ? 2 : 1) ||
      (scoped && (!extended || v.scopeSha256 !== scopeSha256)) ||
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
    if (requireScopedWaivers && parsed.waivers.length && !scoped)
      throw Error("ENGINE_POLICY_SCOPE_REQUIRED");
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
    scopeSha256,
    gateFindings,
    incomplete,
    baseline,
  );
  // Bind the gate to the exact ordered source identities and policy bytes.
  // The clock is relevant only for policies containing time-bound exceptions.
  const staticGate = {
    ...decisionGate,
    riskFindings: decision.decisions.map(({ finding, waived }, i) => ({
      key: gateFindings[i]!.key,
      ordinal: sources[i]!.ordinal,
      ruleId: finding.id,
      ruleVersion: finding.ruleVersion,
      severity: finding.severity,
      rationale: finding.rationale,
      confidence: finding.confidence ?? riskConfidence(finding),
      scope: finding.scope ?? "unknown",
      sourceHash: finding.sourceHash,
      span: { start: finding.span.start, end: finding.span.end },
      line: finding.line,
      column: finding.column,
      evidence: finding.evidence,
      waivable:
        !gateFindings[i]!.nonWaivable && finding.severity !== "critical",
      waived,
      checks: riskGuidance(finding.id),
      alternatives: riskAlternatives(finding.id),
    })),
    ...(policy
      ? {
          waiverReview: {
            statuses: policy.statuses,
            decisions: policy.decisions,
          },
        }
      : {}),
    configSha256,
    sourceSetSha256: hash(
      Buffer.from(
        JSON.stringify(
          migrations.map((m) => [m.ordinal, m.relativePath, m.sha256]),
        ),
      ),
    ),
    policySha256: policy?.policySha256 ?? null,
    ...(policy ? { evaluatedAt } : {}),
  };
  const verifyPolicy = async () => {
    if (
      waiver !== undefined &&
      policy &&
      hash((await readLocalJson(guard.selected, waiver, policyBytes)).bytes) !==
        policy.policySha256
    )
      throw Error("ENGINE_POLICY_CHANGED");
  };
  return { policy, staticGate, verifyPolicy };
}
