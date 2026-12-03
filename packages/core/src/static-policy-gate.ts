import { exactRecord, sha256 } from "./rehearsal-contract.js";
import { RULE_VERSION } from "./risk-rules.js";

export type StaticGateMode = "strict" | "regression-only";
export type StaticGateFinding = {
  key: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  waived: boolean;
  nonWaivable: boolean;
};
type StaticBaselineFields = {
  kind: "static-policy-baseline";
  ruleVersion: string;
  scopeSha256: string;
  complete: boolean;
  findings: string[];
};
export type StaticBaseline = StaticBaselineFields &
  ({ schemaVersion: 1 } | { schemaVersion: 2; waivedFindings: string[] });

export function parseStaticBaseline(input: unknown): StaticBaseline {
  const v2 =
    !!input &&
    typeof input === "object" &&
    (input as { schemaVersion?: unknown }).schemaVersion === 2;
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "ruleVersion",
    "scopeSha256",
    "complete",
    "findings",
    ...(v2 ? ["waivedFindings"] : []),
  ]);
  if (
    r.schemaVersion !== (v2 ? 2 : 1) ||
    r.kind !== "static-policy-baseline" ||
    typeof r.ruleVersion !== "string" ||
    !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(r.ruleVersion) ||
    typeof r.complete !== "boolean" ||
    !Array.isArray(r.findings) ||
    r.findings.length > 20000
  )
    throw Error("STATIC_BASELINE_SHAPE");
  const findings = r.findings.map(sha256).sort();
  if (new Set(findings).size !== findings.length)
    throw Error("STATIC_BASELINE_DUPLICATE");
  const fields: StaticBaselineFields = {
    kind: "static-policy-baseline",
    ruleVersion: r.ruleVersion,
    scopeSha256: sha256(r.scopeSha256),
    complete: r.complete,
    findings,
  };
  if (!v2) return { ...fields, schemaVersion: 1 };
  if (
    !Array.isArray(r.waivedFindings) ||
    r.waivedFindings.length > findings.length
  )
    throw Error("STATIC_BASELINE_WAIVERS");
  const waivedFindings = r.waivedFindings.map(sha256).sort();
  const known = new Set(findings);
  if (
    new Set(waivedFindings).size !== waivedFindings.length ||
    waivedFindings.some((key) => !known.has(key))
  )
    throw Error("STATIC_BASELINE_WAIVERS");
  return { ...fields, schemaVersion: 2, waivedFindings };
}

export function evaluateStaticGate(
  mode: StaticGateMode,
  scopeSha256: string,
  findings: readonly StaticGateFinding[],
  incomplete: boolean,
  baselineInput: unknown = null,
) {
  if (
    (mode !== "strict" && mode !== "regression-only") ||
    findings.length > 20000 ||
    typeof incomplete !== "boolean"
  )
    throw Error("STATIC_GATE_SHAPE");
  sha256(scopeSha256);
  const keys = findings.map((f) => sha256(f.key));
  const unique = new Set(keys);
  const baseline =
    baselineInput === null ? null : parseStaticBaseline(baselineInput);
  const comparable =
    mode === "regression-only" &&
    baseline?.schemaVersion === 2 &&
    baseline.complete &&
    baseline.scopeSha256 === scopeSha256 &&
    baseline.ruleVersion === RULE_VERSION;
  const prior = new Set(comparable ? baseline.findings : []);
  const priorWaived = new Set(
    comparable && baseline?.schemaVersion === 2 ? baseline.waivedFindings : [],
  );
  const waivedKeys = new Set<string>();
  let revokedWaivers = 0;
  let blockingRevocations = 0;
  let blocking = 0,
    existing = 0,
    introduced = 0,
    waived = 0;
  for (const f of findings) {
    if (
      !["critical", "high", "medium", "low", "info"].includes(f.severity) ||
      typeof f.waived !== "boolean" ||
      typeof f.nonWaivable !== "boolean"
    )
      throw Error("STATIC_GATE_FINDING");
    const old = prior.has(f.key);
    if (old) existing++;
    else introduced++;
    const protectedFinding = f.nonWaivable || f.severity === "critical";
    if (f.waived && !protectedFinding) {
      waived++;
      waivedKeys.add(f.key);
    } else {
      const revoked = priorWaived.has(f.key);
      if (revoked) revokedWaivers++;
      if (
        protectedFinding ||
        (f.severity === "high" && (mode === "strict" || !old || revoked))
      ) {
        blocking++;
        if (revoked) blockingRevocations++;
      }
    }
  }
  const reasons: string[] = [];
  if (incomplete) reasons.push("INCOMPLETE_ANALYSIS");
  if (unique.size !== keys.length) reasons.push("AMBIGUOUS_FINDINGS");
  if (mode === "regression-only" && !comparable)
    reasons.push("BASELINE_NOT_COMPARABLE");
  if (blockingRevocations) reasons.push("WAIVER_NO_LONGER_ACTIVE");
  if (blocking) reasons.push("BLOCKING_FINDINGS");
  const verdict = reasons.length
    ? blocking
      ? "FAIL"
      : "INCONCLUSIVE"
    : "PASS";
  return {
    kind: "static-policy-gate" as const,
    mode,
    verdict,
    comparable,
    blocking,
    existing,
    introduced,
    waived,
    revokedWaivers,
    reasons,
    baseline: {
      schemaVersion: 2 as const,
      kind: "static-policy-baseline" as const,
      scopeSha256,
      ruleVersion: RULE_VERSION,
      complete: !incomplete && unique.size === keys.length,
      findings: [...unique].sort(),
      waivedFindings: [...waivedKeys].sort(),
    },
    provenance: "local-unverified" as const,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
