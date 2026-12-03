import { exactRecord, boundedInteger, sha256 } from "./rehearsal-contract.js";
import { RULE_VERSION, rules, type Finding } from "./risk-rules.js";
import {
  reviewWaiver,
  waiverScopeKey,
  type Waiver,
  type WaiverStatus,
} from "./risk-policy.js";
import { limits } from "./migrations.js";
const knownIds = new Set(
  Object.values(rules).flatMap((group) => group.map((r) => r.id)),
);
function invalid(): never {
  throw Error("INVALID_WAIVER_POLICY");
}
function utc(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)
  )
    return invalid();
  const d = new Date(v);
  if (!Number.isFinite(d.valueOf()) || d.toISOString() !== v) return invalid();
  return v;
}
function text(v: unknown, max: number) {
  if (
    typeof v !== "string" ||
    !v.trim() ||
    v.length > max ||
    /[\u0000-\u001f\u007f]/.test(v)
  )
    return invalid();
  return v;
}
export function parseWaiverPolicy(raw: unknown) {
  const r = exactRecord(raw, ["schemaVersion", "kind", "asOf", "waivers"]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "risk-waiver-policy" ||
    !Array.isArray(r.waivers) ||
    r.waivers.length > 1000
  )
    return invalid();
  const asOf = utc(r.asOf);
  const waivers: Waiver[] = r.waivers.map((row) => {
    const w = exactRecord(row, [
      "ruleId",
      "ruleVersion",
      "sourceHash",
      "start",
      "end",
      "owner",
      "reason",
      "expiresAt",
    ]);
    if (
      typeof w.ruleId !== "string" ||
      !knownIds.has(w.ruleId) ||
      typeof w.ruleVersion !== "string" ||
      !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(w.ruleVersion)
    )
      return invalid();
    const start = boundedInteger(w.start, 0, limits.bytes - 1);
    return {
      ruleId: w.ruleId,
      ruleVersion: w.ruleVersion,
      sourceHash: sha256(w.sourceHash),
      start,
      end: boundedInteger(w.end, start + 1, limits.bytes),
      owner: text(w.owner, 128),
      reason: text(w.reason, 500),
      expiresAt: utc(w.expiresAt),
    };
  });
  if (new Set(waivers.map(waiverScopeKey)).size !== waivers.length)
    throw Error("DUPLICATE_WAIVER");
  return { asOf, waivers };
}
export function evaluateWaiverPolicy(
  findings: readonly Finding[],
  policy: ReturnType<typeof parseWaiverPolicy>,
  evaluatedAt = policy.asOf,
) {
  const evaluationTime = utc(evaluatedAt);
  if (Date.parse(policy.asOf) > Date.parse(evaluationTime))
    throw Error("POLICY_FUTURE_AS_OF");
  if (findings.length > 20000 || policy.waivers.length > 1000)
    throw Error("POLICY_LIMIT");
  if (
    new Set(policy.waivers.map(waiverScopeKey)).size !== policy.waivers.length
  )
    throw Error("DUPLICATE_WAIVER");
  const byKey = new Map<string, Finding[]>();
  for (const f of findings) {
    const k = waiverScopeKey({
      ruleId: f.id,
      ruleVersion: f.ruleVersion,
      sourceHash: f.sourceHash,
      start: f.span.start,
      end: f.span.end,
    });
    const list = byKey.get(k) ?? [];
    list.push(f);
    byKey.set(k, list);
  }
  const statuses: Record<WaiverStatus | "ambiguous", number> = {
    active: 0,
    expired: 0,
    "not-matched": 0,
    forbidden: 0,
    invalid: 0,
    ambiguous: 0,
  };
  const waived = new Set<Finding>();
  const decisions = policy.waivers.map((w, i) => {
    const list = byKey.get(waiverScopeKey(w)) ?? [];
    const status =
      list.length === 0
        ? "not-matched"
        : list.length !== 1
          ? "ambiguous"
          : reviewWaiver(list[0]!, w, evaluationTime);
    statuses[status]++;
    if (status === "active") waived.add(list[0]!);
    return { ordinal: i + 1, status };
  });
  const open = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) if (!waived.has(f)) open[f.severity]++;
  return {
    kind: "risk-waiver-review" as const,
    ruleVersion: RULE_VERSION,
    asOf: policy.asOf,
    ...(evaluationTime !== policy.asOf ? { evaluatedAt: evaluationTime } : {}),
    decisions,
    statuses,
    findings: findings.length,
    waived: waived.size,
    open,
    executable: false as const,
    verdict: "INCONCLUSIVE" as const,
    release: "INCONCLUSIVE" as const,
    provenance: "declared-unverified" as const,
  };
}
