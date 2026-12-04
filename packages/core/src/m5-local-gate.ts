import {
  compareM5Reports,
  importM5Report,
  type M5Outcome,
} from "./m5-evidence.js";

export type M5GateMode = "strict" | "regression-only";
export type M5GateScope = "static-review" | "owned-rehearsal";
const staticNotApplicable = new Set([
  "FIXTURE_UNKNOWN",
  "PLAN_UNKNOWN",
  "TIME_UNKNOWN",
  "JOURNAL_UNBOUND",
  "PARTIAL_RUN",
]);
/** This evaluates claims against an explicit scope. Only the adapter may expose a
 * local verdict after re-reading bound sources. It grants no execution or release authority. */
export function evaluateM5LocalClaims(
  current: unknown,
  scope: M5GateScope,
  mode: M5GateMode,
  baseline?: unknown,
  baselineSha256?: string,
) {
  const e = importM5Report(current),
    r = e.report;
  if (scope !== "static-review" && scope !== "owned-rehearsal")
    throw Error("M5_POLICY_SCOPE");
  if (mode !== "strict" && mode !== "regression-only")
    throw Error("M5_POLICY_MODE");
  const reasons: string[] = [];
  const check = (v: typeof r) => {
    if (scope === "static-review") {
      if (
        v.targetKind !== "none" ||
        v.executionStatus !== "NOT_RUN" ||
        !v.version ||
        !v.configSha256 ||
        !v.scopeSha256 ||
        !v.sourceSha256 ||
        !v.policySha256 ||
        v.omissions.some((code) => !staticNotApplicable.has(code)) ||
        v.findings.some((f) => !f.semanticSha256 || !f.sourceIdentitySha256)
      )
        return false;
      return true;
    }
    return (
      v.targetKind === "owned-disposable" &&
      v.executionStatus === "COMPLETED" &&
      v.cleanup === "CLEANED" &&
      v.recovery === "VERIFIED" &&
      !!v.version &&
      !!v.startedAt &&
      !!v.finishedAt &&
      v.assertions.length > 0 &&
      v.observations.length > 0 &&
      v.omissions.every((code) => code === "STATIC_FINDINGS_OMITTED") &&
      v.assertions.every(
        (a) =>
          !!a.semanticSha256 &&
          !!a.sourceSha256 &&
          (a.verdict === "PASS" || a.verdict === "FAIL"),
      )
    );
  };
  if (!check(r)) reasons.push("REQUIRED_EVIDENCE_MISSING");
  let failed =
    scope === "static-review"
      ? r.findings.some(
          (f) => f.severity === "critical" || f.severity === "high",
        )
      : r.outcome === "FAIL" || r.assertions.some((a) => a.verdict === "FAIL");
  if (mode === "regression-only") {
    if (baseline === undefined || !baselineSha256)
      reasons.push("BASELINE_REQUIRED");
    else {
      const b = importM5Report(baseline).report,
        cmp = compareM5Reports(baseline, current, baselineSha256);
      if (!check(b)) reasons.push("BASELINE_NOT_COMPARABLE");
      if (scope === "static-review") {
        if (
          !cmp.staticComparable ||
          cmp.findingChanges.some((f) => f.change === "unknown")
        )
          reasons.push("BASELINE_NOT_COMPARABLE");
        const blocking = new Set(
          r.findings
            .filter((f) => f.severity === "critical" || f.severity === "high")
            .map((f) => f.identitySha256),
        );
        failed = cmp.findingChanges.some(
          (f) =>
            f.change === "new-finding" &&
            f.currentIdentitySha256 !== null &&
            blocking.has(f.currentIdentitySha256),
        );
      } else {
        if (
          !cmp.comparable ||
          cmp.rows.some(
            (x) => x.change === "unknown" || x.change === "changed-expectation",
          ) ||
          cmp.observationChanges.some((x) => x.change === "unknown")
        )
          reasons.push("BASELINE_NOT_COMPARABLE");
        failed =
          cmp.rows.some(
            (x) => x.change === "introduced" || x.change === "new-finding",
          ) ||
          (r.outcome === "FAIL" &&
            !r.assertions.some((a) => a.verdict === "FAIL"));
      }
    }
  } else if (baseline !== undefined || baselineSha256 !== undefined)
    throw Error("M5_POLICY_UNEXPECTED_BASELINE");
  if (
    scope === "owned-rehearsal" &&
    r.outcome !== "PASS" &&
    r.outcome !== "FAIL"
  )
    reasons.push("RUN_NOT_CONCLUSIVE");
  let verdict: M5Outcome;
  if (failed) verdict = "FAIL";
  else if (
    scope === "owned-rehearsal" &&
    ["CANCELLED", "SKIP", "UNSUPPORTED", "NOT_RUN"].includes(r.outcome)
  )
    verdict = r.outcome;
  else if (reasons.length) verdict = "BLOCKED";
  else verdict = "PASS";
  return {
    policyVersion: 2,
    scope,
    mode,
    verdict,
    executionStatus: r.executionStatus,
    executionOutcome: r.outcome,
    reasons: [...new Set(reasons)],
    exitCode:
      verdict === "PASS"
        ? 0
        : verdict === "FAIL"
          ? 1
          : verdict === "BLOCKED" || verdict === "CANCELLED"
            ? 4
            : 3,
    release: "INCONCLUSIVE" as const,
    publicationAuthorized: false as const,
    executable: false as const,
  };
}
