import type { inspectStatementJournal } from "./statement-journal.js";
export type StatementReview = ReturnType<typeof inspectStatementJournal>;
export function compareStatementRuns(a: StatementReview, b: StatementReview) {
  const comparable = a.planSha256 === b.planSha256 && a.planned === b.planned;
  return {
    kind: "statement-run-comparison" as const,
    comparable,
    beforeChainSha256: a.chainSha256,
    afterChainSha256: b.chainSha256,
    delta: comparable
      ? {
          completed: b.completed - a.completed,
          expectedErrors: b.expectedErrors - a.expectedErrors,
          snapshots: b.snapshots - a.snapshots,
          failed: b.failed - a.failed,
          unknown: b.unknown - a.unknown,
        }
      : null,
    outcome: !comparable
      ? "UNKNOWN"
      : a.claimedResult === b.claimedResult
        ? "UNCHANGED"
        : a.claimedResult === "PASS"
          ? "REGRESSION_CLAIM"
          : b.claimedResult === "PASS"
            ? "RESOLUTION_CLAIM"
            : "UNKNOWN",
    provenance: "local-unverified" as const,
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
export function statementMarkdown(r: StatementReview) {
  return [
    "# Persistivo statement journal review (unverified)",
    "",
    "Claimed result: " + r.claimedResult + "; release: INCONCLUSIVE.",
    "",
    "| Metric | Value |",
    "| --- | ---: |",
    "| Planned steps | " + r.planned + " |",
    "| Completed steps | " + r.completed + " |",
    "| Snapshots | " + r.snapshots + " |",
    "| Expected errors | " + r.expectedErrors + " |",
    "| Failed | " + r.failed + " |",
    "| Unknown | " + r.unknown + " |",
    "",
    "Chain SHA-256: " + r.chainSha256,
    "",
    "No resume, cleanup or execution authority.",
    "",
  ].join("\n");
}
export function statementJUnit(r: StatementReview) {
  const cases = Array.from(
    { length: r.planned },
    (_, i) =>
      '<testcase classname="persistivo.statement.claim" name="step-' +
      (i + 1) +
      '">' +
      (i < r.completed
        ? ""
        : i === r.completed && r.failed
          ? '<failure message="claimed failure"/>'
          : '<skipped message="not confirmed"/>') +
      "</testcase>",
  );
  cases.push(
    '<testcase classname="persistivo.gate" name="release"><error message="unverified journal"/></testcase>',
  );
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="persistivo.statement.unverified" tests="' +
    cases.length +
    '" failures="' +
    r.failed +
    '" skipped="' +
    (r.planned - r.completed - r.failed) +
    '" errors="1">' +
    cases.join("") +
    "</testsuite>\n"
  );
}
