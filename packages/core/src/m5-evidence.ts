import { createHash } from "node:crypto";
import { exactRecord, sha256, boundedInteger } from "./rehearsal-contract.js";

export const outcomes = ["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED", "SKIP", "CANCELLED", "UNSUPPORTED", "NOT_RUN"] as const;
export type M5Outcome = (typeof outcomes)[number];
const choose = <T extends string>(value: unknown, allowed: readonly T[]): T => {
  if (typeof value !== "string" || !allowed.includes(value as T)) throw Error("M5_INVALID_ENUM");
  return value as T;
};
const nullableHash = (value: unknown) => value === null ? null : sha256(value);
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const evidenceDigest = digest;
const iso = (value: unknown) => {
  if (value === null) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw Error("M5_INVALID_TIME");
  return value;
};
const id = (value: unknown) => {
  if (typeof value !== "string" || !/^[a-f0-9]{32}$/.test(value)) throw Error("M5_INVALID_RUN");
  return value;
};
const numberOrNull = (value: unknown) => value === null ? null : boundedInteger(value, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);

export const omissions = ["CONFIG_UNKNOWN", "FIXTURE_UNKNOWN", "SCOPE_UNKNOWN", "POLICY_UNKNOWN", "TIME_UNKNOWN", "SOURCE_UNKNOWN", "PLAN_UNKNOWN", "PARTIAL_RUN", "JOURNAL_UNBOUND", "LEGACY_VERSION", "STATIC_FINDINGS_OMITTED", "OBSERVATIONS_OMITTED"] as const;
type Omission = (typeof omissions)[number];
export function parseM5Report(input: unknown) {
  const r = exactRecord(input, ["schemaVersion", "kind", "runId", "projectSha256", "engine", "version", "configSha256", "sourceSha256", "fixtureSha256", "planSha256", "scopeSha256", "policySha256", "adapterVersion", "targetKind", "startedAt", "finishedAt", "journalSha256", "executionStatus", "outcome", "cleanup", "recovery", "assertions", "omissions"]);
  if (r.schemaVersion !== 2 || r.kind !== "persistivo-run-evidence") throw Error("M5_UNSUPPORTED_SCHEMA");
  const engine = choose(r.engine, ["postgresql", "mysql", "mariadb", "sqlite"] as const);
  if (r.version !== null && (typeof r.version !== "string" || !/^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(r.version))) throw Error("M5_INVALID_VERSION");
  if (r.adapterVersion !== "m5-v1") throw Error("M5_UNSUPPORTED_ADAPTER");
  const startedAt = iso(r.startedAt), finishedAt = iso(r.finishedAt);
  if ((startedAt === null) !== (finishedAt === null) || (startedAt && finishedAt && startedAt > finishedAt)) throw Error("M5_INVALID_TIME");
  const executionStatus = choose(r.executionStatus, ["COMPLETED", "PARTIAL", "NOT_RUN", "CANCELLED"] as const);
  const outcome = choose(r.outcome, outcomes);
  const cleanup = choose(r.cleanup, ["CLEANED", "NOT_REQUIRED", "UNKNOWN"] as const);
  const recovery = choose(r.recovery, ["VERIFIED", "UNVERIFIED", "NOT_REQUIRED"] as const);
  if (!Array.isArray(r.assertions) || r.assertions.length > 256 || !Array.isArray(r.omissions) || r.omissions.length > omissions.length) throw Error("M5_REPORT_LIMIT");
  const assertions = r.assertions.map((v) => {
    const a = exactRecord(v, ["identitySha256", "semanticSha256", "sourceSha256", "expected", "actual", "verdict"]);
    const expected = numberOrNull(a.expected), actual = numberOrNull(a.actual);
    const verdict = choose(a.verdict, outcomes);
    if (expected !== null && actual !== null && verdict !== (expected === actual ? "PASS" : "FAIL")) throw Error("M5_ASSERTION_CONTRADICTION");
    if (expected !== null && actual === null && (verdict === "PASS" || verdict === "FAIL")) throw Error("M5_ASSERTION_MISSING");
    if (expected === null && (actual !== null || verdict === "PASS" || verdict === "FAIL")) throw Error("M5_ASSERTION_MISSING_EXPECTATION");
    return { identitySha256: sha256(a.identitySha256), semanticSha256: nullableHash(a.semanticSha256), sourceSha256: nullableHash(a.sourceSha256), expected, actual, verdict };
  }).sort((a,b) => a.identitySha256.localeCompare(b.identitySha256));
  if (new Set(assertions.map(a => a.identitySha256)).size !== assertions.length) throw Error("M5_DUPLICATE_ASSERTION");
  const missing = r.omissions.map(v => choose(v, omissions)).sort();
  if (new Set(missing).size !== missing.length) throw Error("M5_DUPLICATE_OMISSION");
  const configSha256 = nullableHash(r.configSha256), sourceSha256 = nullableHash(r.sourceSha256), fixtureSha256 = nullableHash(r.fixtureSha256), planSha256 = nullableHash(r.planSha256), scopeSha256 = nullableHash(r.scopeSha256), policySha256 = nullableHash(r.policySha256), journalSha256 = nullableHash(r.journalSha256);
  const required: [unknown, Omission][] = [[configSha256,"CONFIG_UNKNOWN"],[sourceSha256,"SOURCE_UNKNOWN"],[fixtureSha256,"FIXTURE_UNKNOWN"],[planSha256,"PLAN_UNKNOWN"],[scopeSha256,"SCOPE_UNKNOWN"],[policySha256,"POLICY_UNKNOWN"],[startedAt,"TIME_UNKNOWN"],[journalSha256,"JOURNAL_UNBOUND"]];
  if (required.some(([v,code]) => v === null && !missing.includes(code)) || (executionStatus !== "COMPLETED" && !missing.includes("PARTIAL_RUN"))) throw Error("M5_UNDECLARED_OMISSION");
  if (outcome === "PASS" && (executionStatus !== "COMPLETED" || cleanup !== "CLEANED" || !assertions.length || assertions.some(a => a.verdict !== "PASS"))) throw Error("M5_FALSE_PASS");
  if ((executionStatus === "CANCELLED") !== (outcome === "CANCELLED")) throw Error("M5_CANCELLED_CONTRADICTION");
  if (executionStatus === "NOT_RUN" && (outcome === "PASS" || outcome === "FAIL")) throw Error("M5_UNEXECUTED_CONTRADICTION");
  return { schemaVersion: 2 as const, kind: "persistivo-run-evidence" as const, runId: id(r.runId), projectSha256: sha256(r.projectSha256), engine, version: r.version, configSha256, sourceSha256, fixtureSha256, planSha256, scopeSha256, policySha256, adapterVersion: "m5-v1" as const, targetKind: choose(r.targetKind, ["owned-disposable", "none"] as const), startedAt, finishedAt, journalSha256, executionStatus, outcome, cleanup, recovery, assertions, omissions: missing };
}
export type M5Report = ReturnType<typeof parseM5Report>;
export function sealM5Report(input: unknown) {
  const report = parseM5Report(input);
  return { report, sha256: digest(report) };
}
export function importM5Report(input: unknown) {
  const envelope = exactRecord(input, ["report", "sha256"]);
  const sealed = sealM5Report(envelope.report);
  if (sha256(envelope.sha256) !== sealed.sha256) throw Error("M5_EVIDENCE_DIGEST_MISMATCH");
  return { ...sealed, provenance: "external-unverified" as const, release: "INCONCLUSIVE" as const };
}

const comparableFields = ["projectSha256","engine","version","fixtureSha256","scopeSha256","policySha256","adapterVersion","targetKind"] as const;
export function compareM5Reports(beforeInput: unknown, afterInput: unknown, baselineSha256: string) {
  const before = importM5Report(beforeInput), after = importM5Report(afterInput);
  if (before.sha256 !== sha256(baselineSha256)) throw Error("M5_BASELINE_DIGEST_MISMATCH");
  const a = before.report, b = after.report;
  const reasons: string[] = comparableFields.filter(k => a[k] === null || a[k] !== b[k]);
  if (a.executionStatus !== "COMPLETED" || b.executionStatus !== "COMPLETED") reasons.push("PARTIAL_RUN");
  if (!a.configSha256 || !b.configSha256 || !a.sourceSha256 || !b.sourceSha256 || !a.planSha256 || !b.planSha256) reasons.push("MISSING_BINDING");
  if (!a.journalSha256 || !b.journalSha256) reasons.push("JOURNAL_UNBOUND");
  const left = new Map(a.assertions.map(x => [x.identitySha256,x])), right = new Map(b.assertions.map(x => [x.identitySha256,x]));
  const rows = [...new Set([...left.keys(),...right.keys()])].sort().map(identitySha256 => {
    const old = left.get(identitySha256), current = right.get(identitySha256);
    let change: "introduced" | "existing" | "resolved" | "stable" | "new-finding" | "changed-expectation" | "unknown" = "unknown";
    if (!reasons.length && old && current) {
      if (old.expected !== current.expected) change = "changed-expectation";
      else if (old.semanticSha256 && old.semanticSha256 === current.semanticSha256 && old.sourceSha256 && current.sourceSha256 && ["PASS","FAIL"].includes(old.verdict) && ["PASS","FAIL"].includes(current.verdict)) {
        change = old.verdict === "PASS" ? current.verdict === "PASS" ? "stable" : "introduced" : current.verdict === "PASS" ? "resolved" : "existing";
      }
    } else if (!reasons.length && !old && current?.verdict === "FAIL") change = "new-finding";
    return {identitySha256, before: old?.verdict ?? "NOT_RUN", after: current?.verdict ?? "NOT_RUN", change};
  });
  return { kind: "m5-comparison" as const, baselineSha256: before.sha256, currentSha256: after.sha256, comparable: reasons.length === 0, reasons, rows, release: "INCONCLUSIVE" as const, provenance: "external-unverified" as const, causalAttribution: false as const };
}
export function evaluateM5Gate(current: unknown, mode: "strict" | "regression-only", baseline?: unknown, baselineSha256?: string) {
  const e = importM5Report(current), r = e.report;
  const reasons: string[] = [];
  if (mode !== "strict" && mode !== "regression-only") throw Error("M5_INVALID_POLICY");
  if (r.executionStatus !== "COMPLETED" || r.cleanup !== "CLEANED" || r.omissions.length || r.targetKind !== "owned-disposable" || !r.version || !r.assertions.length || r.recovery === "UNVERIFIED" || r.assertions.some(a => !a.semanticSha256 || !a.sourceSha256 || !["PASS","FAIL"].includes(a.verdict))) reasons.push("REQUIRED_EVIDENCE_MISSING");
  let failed = r.outcome === "FAIL" || r.assertions.some(a => a.verdict === "FAIL");
  if (mode === "regression-only") {
    if (baseline === undefined || baselineSha256 === undefined) reasons.push("BASELINE_REQUIRED");
    else {
      const comparison = compareM5Reports(baseline, current, baselineSha256);
      if (!comparison.comparable || comparison.rows.some(x => x.change === "unknown" || x.change === "changed-expectation")) reasons.push("BASELINE_NOT_COMPARABLE");
      failed = comparison.rows.some(x => x.change === "introduced" || x.change === "new-finding") || (r.outcome === "FAIL" && !r.assertions.some(a => a.verdict === "FAIL"));
    }
  }
  if (r.outcome !== "PASS" && r.outcome !== "FAIL") reasons.push("RUN_NOT_CONCLUSIVE");
  // An imported claim cannot authorize execution, local acceptance or publication.
  const claimedVerdict = reasons.length ? "BLOCKED" : failed ? "FAIL" : "PASS";
  return { kind: "m5-gate" as const, policyVersion: 1, mode, claimedVerdict, verdict: failed ? "FAIL" as const : "BLOCKED" as const, reasons: [...reasons, "UNAUTHENTICATED_EVIDENCE"], exitCode: failed ? 1 : 4, release: "INCONCLUSIVE" as const, publicationAuthorized: false as const };
}
export function formatM5Report(input: unknown, format: "json" | "markdown" | "junit") {
  const e = importM5Report(input), r = e.report;
  if (format === "json") return JSON.stringify({report:r,sha256:e.sha256},null,2) + "\n";
  if (format === "markdown") return ["# Persistivo — run evidence", "", "Release: INCONCLUSIVE (unverified claims)", "", "Digest: " + e.sha256, "Run: " + r.runId, "Engine: " + r.engine + " " + (r.version ?? "unknown"), "Outcome: " + r.outcome, "Cleanup: " + r.cleanup, "", "| Assertion digest | Claimed verdict |", "| --- | --- |", ...r.assertions.map(a => "| " + a.identitySha256 + " | " + a.verdict + " |"), "", "Omissions: " + (r.omissions.join(", ") || "none"), ""].join("\n");
  if (format !== "junit") throw Error("M5_INVALID_FORMAT");
  const failures = r.assertions.filter(a => a.verdict === "FAIL").length;
  const skipped = r.assertions.length - failures;
  const cases = r.assertions.map(a => '<testcase classname="persistivo.claim" name="' + a.identitySha256 + '">' + (a.verdict === "FAIL" ? '<failure message="Claimed failure"/>' : '<skipped message="Unverified claim: ' + a.verdict + '"/>') + '</testcase>');
  cases.push('<testcase classname="persistivo.gate" name="release"><error message="Unauthenticated evidence cannot certify release"/></testcase>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="persistivo.m5" tests="' + cases.length + '" failures="' + failures + '" skipped="' + skipped + '" errors="1">' + cases.join("") + "</testsuite>\n";
}
