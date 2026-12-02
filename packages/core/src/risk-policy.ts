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
    !waiver.owner.trim() ||
    !waiver.reason.trim() ||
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
  if (!finding.waivable) return "forbidden";
  return expiry <= time ? "expired" : "active";
}
export function evaluatePolicy(
  findings: readonly Finding[],
  waivers: readonly Waiver[],
  now: string,
) {
  if (waivers.length > 1000 || findings.length > 20000)
    throw new Error("POLICY_LIMIT");
  const decisions = findings.map((f) => ({
    finding: f,
    waived: waivers.some((w) => reviewWaiver(f, w, now) === "active"),
  }));
  return {
    decisions,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
