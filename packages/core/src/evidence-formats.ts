import type { OfflineEvidence } from "./offline-evidence.js";
export function evidenceMarkdown(e: OfflineEvidence): string {
  return [
    "# Persistivo — Offline evidence",
    "",
    "**INCONCLUSIVE — SQL not executed; not a release approval.**",
    "",
    "PostgreSQL declared version: " + e.engine.version,
    "Rule version: " + e.ruleVersion,
    "",
    "| Metric | Count |",
    "| --- | ---: |",
    ...Object.entries(e.summary)
      .filter(([, v]) => typeof v === "number")
      .map(([k, v]) => "| " + k + " | " + v + " |"),
    ...Object.entries(e.summary.severity).map(
      ([k, v]) => "| " + k + " | " + v + " |",
    ),
    "",
    "## Source evidence",
    "",
    "| Source | SHA-256 | Status | Findings |",
    "| --- | --- | --- | ---: |",
    ...e.sources.map(
      (s) =>
        "| " +
        s.sourceId +
        " | " +
        s.sha256 +
        " | " +
        s.status +
        " | " +
        s.staticFindings.length +
        " |",
    ),
    "",
    "## Limitations",
    "",
    ...e.limitations.map((x) => "- " + x),
    "",
  ].join("\n");
}
// Mandatory unexecuted gate is an error, never a passing JUnit suite.
export function evidenceJUnit(e: OfflineEvidence): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<testsuite name="persistivo.offline" tests="1" failures="0" errors="1" skipped="0">' +
    '<testcase classname="persistivo" name="release-readiness"><error type="INCONCLUSIVE" message="Runtime evidence missing">Offline analysis is not release approval. Static findings: ' +
    e.summary.findings +
    "</error></testcase></testsuite>\n"
  );
}
