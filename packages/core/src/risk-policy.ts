import { RULE_VERSION, type Finding } from "./risk-rules.js";
export type Waiver = {
  ruleId: string;
  ruleVersion: string;
  sourceHash: string;
  start: number;
  end: number;
  owner: string;
  reason: string;
  expiresAt: string;
};
export type WaiverStatus =
  | "active"
  | "expired"
  | "not-matched"
  | "forbidden"
  | "invalid";
const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
function timestamp(value: string): number {
  if (!utc.test(value)) return NaN;
  const t = Date.parse(value);
  return Number.isFinite(t) && new Date(t).toISOString() === value ? t : NaN;
}
export function reviewWaiver(
  finding: Finding,
  waiver: Waiver,
  now: string,
): WaiverStatus {
  const time = timestamp(now),
    expiry = timestamp(waiver.expiresAt);
  if (
    !Number.isFinite(time) ||
    !Number.isFinite(expiry) ||
    typeof waiver.owner !== "string" ||
    typeof waiver.reason !== "string" ||
    !waiver.owner.trim() ||
    !waiver.reason.trim() ||
    /[\u0000-\u001f\u007f]/.test(waiver.owner) ||
    /[\u0000-\u001f\u007f]/.test(waiver.reason) ||
    waiver.owner.length > 128 ||
    waiver.reason.length > 500
  )
    return "invalid";
  if (
    waiver.ruleVersion !== RULE_VERSION ||
    finding.ruleVersion !== waiver.ruleVersion ||
    finding.id !== waiver.ruleId ||
    finding.sourceHash !== waiver.sourceHash ||
    finding.span.start !== waiver.start ||
    finding.span.end !== waiver.end
  )
    return "not-matched";
  if (
    !finding.waivable ||
    finding.severity === "critical" ||
    finding.id === "SQL-UNKNOWN" ||
    finding.id.startsWith("SEC-")
  )
    return "forbidden";
  return expiry <= time ? "expired" : "active";
}
export function waiverScopeKey(
  w: Pick<Waiver, "ruleId" | "ruleVersion" | "sourceHash" | "start" | "end">,
) {
  return JSON.stringify([
    w.ruleId,
    w.ruleVersion,
    w.sourceHash,
    w.start,
    w.end,
  ]);
}
export function evaluatePolicy(
  findings: readonly Finding[],
  waivers: readonly Waiver[],
  now: string,
) {
  if (waivers.length > 1000 || findings.length > 20000)
    throw new Error("POLICY_LIMIT");
  const scopes = findings.map((f) =>
    waiverScopeKey({
      ruleId: f.id,
      ruleVersion: f.ruleVersion,
      sourceHash: f.sourceHash,
      start: f.span.start,
      end: f.span.end,
    }),
  );
  const counts = new Map<string, number>();
  for (const scope of scopes) counts.set(scope, (counts.get(scope) ?? 0) + 1);
  const byScope = new Map<string, Waiver[]>();
  for (const waiver of waivers) {
    const scope = waiverScopeKey(waiver),
      group = byScope.get(scope) ?? [];
    group.push(waiver);
    byScope.set(scope, group);
  }
  const decisions = findings.map((f, i) => {
    const scope = scopes[i]!,
      candidates = byScope.get(scope) ?? [];
    return {
      finding: f,
      waived:
        counts.get(scope) === 1 &&
        candidates.length === 1 &&
        reviewWaiver(f, candidates[0]!, now) === "active",
    };
  });
  return {
    decisions,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
