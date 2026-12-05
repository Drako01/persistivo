import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
import { verifyOrganizationPolicy } from "./enterprise-policy.js";
import { reviewEnterprisePortfolio } from "../../core/src/enterprise-intelligence.js";
import { localPath } from "./local-path.js";

export async function enterpriseReview(
  root: string,
  portfolio: string,
  policy: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENTERPRISE_ROOT_MISMATCH");
  await guard.verify();
  const a = await readLocalJson(guard.selected, portfolio, 1024 * 1024);
  await guard.verify();
  const b = await readLocalJson(guard.selected, policy, 16384);
  await guard.verify();
  const parsed = verifyOrganizationPolicy(b.value);
  const result = reviewEnterprisePortfolio(a.value, parsed);
  const portfolioSha256 = hash(a.bytes),
    inputPolicySha256 = hash(b.bytes);
  await guard.verify();
  if (
    hash(
      (await readLocalJson(guard.selected, portfolio, 1024 * 1024)).bytes,
    ) !== portfolioSha256 ||
    hash((await readLocalJson(guard.selected, policy, 16384)).bytes) !==
      inputPolicySha256
  )
    throw Error("ENTERPRISE_INPUT_CHANGED");
  await guard.verify();
  const report = { ...result, portfolioSha256, inputPolicySha256 };
  if (Buffer.byteLength(JSON.stringify(report)) > 4 * 1024 * 1024)
    throw Error("ENTERPRISE_OUTPUT_LIMIT");
  return report;
}
export function enterpriseMarkdown(
  report: Awaited<ReturnType<typeof enterpriseReview>>,
) {
  const lines = [
    "# Persistivo enterprise review",
    "",
    "Local declared metadata; no execution or release authority.",
    "",
    "Policy SHA-256: " + report.policySha256,
    "Portfolio SHA-256: " + report.portfolioSha256,
    "",
    "Outcome: " + report.verdict,
    "Projects: " + report.projects,
    "Snapshots: " + report.snapshots,
    "",
    "| Project digest | Scope digest | Engine | Version | Environment | Epoch start | Observed at | Deployment | Critical | High | Drift | Outcome |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |",
    ...report.health
      .map((h) =>
        [
          h.projectSha256,
          h.scopeSha256,
          h.engine,
          h.version,
          h.environment,
          h.epochStartedAt,
          h.capturedAt,
          h.currentVersion ? "current" : "historical",
          h.critical,
          h.high,
          h.drift,
          h.verdict,
        ].join(" | "),
      )
      .map((x) => "| " + x + " |"),
    "",
    "## Policy observations by snapshot",
    "| Project digest | Scope digest | Engine | Version | Environment | Observed at | Critical | High | Drift | Unresolved dependencies | Outcome | Violations |",
    "| --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- |",
    ...report.health.flatMap((h) =>
      h.observations.map(
        (o) =>
          "| " +
          [
            h.projectSha256,
            h.scopeSha256,
            h.engine,
            h.version,
            h.environment,
            o.capturedAt,
            o.critical,
            o.high,
            o.drift ?? "unknown",
            o.unresolvedDependencies.length,
            o.verdict,
            o.violations.join(", "),
          ].join(" | ") +
          " |",
      ),
    ),
    "",
    "## Unresolved dependencies by observation",
    ...report.health.flatMap((h) =>
      h.observations.flatMap((o) =>
        o.unresolvedDependencyEdges.map(
          (edge) =>
            "- " +
            h.projectSha256 +
            " / " +
            h.scopeSha256 +
            " / " +
            h.engine +
            " " +
            h.version +
            " / " +
            h.environment +
            " / " +
            o.capturedAt +
            ": " +
            edge.objectSha256 +
            " → " +
            edge.dependencySha256,
        ),
      ),
    ),
    "",
    "## Current finding reviews",
    ...report.health.flatMap((h) =>
      h.findingActions.map(
        (f) =>
          "- " +
          h.projectSha256 +
          " / " +
          h.scopeSha256 +
          " / " +
          h.engine +
          " " +
          h.version +
          " / " +
          h.environment +
          " / " +
          h.capturedAt +
          ": " +
          f.identitySha256 +
          " (" +
          f.severity +
          ") " +
          (f.rule ?? "unclassified") +
          " → " +
          f.action +
          " (review required)",
      ),
    ),
    "",
    "## Environment comparisons",
    ...report.comparisons.map(
      (c) =>
        "- " +
        c.projectSha256 +
        " / " +
        c.scopeSha256 +
        " / " +
        c.engine +
        " " +
        c.version +
        " " +
        c.from +
        " (" +
        c.fromCapturedAt +
        ") → " +
        c.to +
        " (" +
        c.toCapturedAt +
        "): " +
        c.changes.length +
        " changes (" +
        c.unknownDrift +
        " unknown), " +
        c.impacted.length +
        " potentially affected objects; " +
        c.verdict +
        ". " +
        c.violations.join(", "),
    ),
    "",
    "## Incompatible environments",
    ...report.incompatible.map(
      (c) =>
        "- " +
        c.projectSha256 +
        " / " +
        c.scopeSha256 +
        " / " +
        c.engine +
        " " +
        c.from +
        " (" +
        c.fromVersion +
        " / " +
        c.fromCapturedAt +
        ") → " +
        c.to +
        " (" +
        c.toVersion +
        " / " +
        c.toCapturedAt +
        "): version-mismatch",
    ),
    "",
    "## Historical version transitions",
    ...report.versionTransitions.map(
      (c) =>
        "- " +
        c.projectSha256 +
        " / " +
        c.scopeSha256 +
        " / " +
        c.engine +
        " / " +
        c.environment +
        ": " +
        c.fromVersion +
        " (" +
        c.fromCapturedAt +
        ") → " +
        c.toVersion +
        " (" +
        c.toCapturedAt +
        "): version-mismatch",
    ),
    "",
    "## Policy violations",
    ...[...report.health, ...report.comparisons].flatMap((c) =>
      c.violations.map(
        (v) => "- " + c.projectSha256 + " / " + c.engine + ": " + v,
      ),
    ),
    "",
    "## Historical changes and cross-environment review",
    ...[
      ...report.health.flatMap((h) =>
        h.history.map((c) => ({
          ...c,
          projectSha256: h.projectSha256,
          scopeSha256: h.scopeSha256,
          engine: h.engine,
          version: h.version,
          from: h.environment,
          to: h.environment,
        })),
      ),
      ...report.comparisons,
    ].flatMap((c) => [
      "- " +
        c.projectSha256 +
        " / " +
        c.scopeSha256 +
        " / " +
        c.engine +
        " " +
        c.version +
        " / " +
        c.from +
        " (" +
        c.fromCapturedAt +
        ") → " +
        c.to +
        " (" +
        c.toCapturedAt +
        "): " +
        c.changes.length +
        " changes, " +
        c.regressions.length +
        " regressions, " +
        c.impacted.length +
        " impacted objects.",
      ...c.findingChanges
        .filter((f) => f.change !== "unchanged")
        .map(
          (f) =>
            "  - Finding: " +
            f.identitySha256 +
            " " +
            f.change +
            " (" +
            (f.before ?? "—") +
            " → " +
            (f.after ?? "—") +
            ")",
        ),
      ...c.unknownComponentCoverage.map(
        (id) => "  - Component coverage unknown: " + id,
      ),
      ...c.unresolvedDependencyEdges.map(
        (edge) =>
          "  - Unresolved dependency (" +
          edge.side +
          "): " +
          edge.objectSha256 +
          " → " +
          edge.dependencySha256,
      ),
      ...c.findingActions.map(
        (f) =>
          "  - Finding review: " +
          f.identitySha256 +
          " " +
          (f.rule ?? "unclassified") +
          " → " +
          f.action,
      ),
      ...c.remediation.map(
        (r) =>
          "  - " + r.identitySha256 + ": " + r.action + " (review required)",
      ),
    ]),
    "",
    "Remediation requires human review. No SQL or document mutation is generated.",
  ];
  return lines.join("\n") + "\n";
}

/** CI may reject observations; it never promotes imported data to release authority. */
export function enterpriseGate(
  report: Awaited<ReturnType<typeof enterpriseReview>>,
) {
  const violations =
    report.health.reduce((n, h) => n + h.violations.length, 0) +
    report.comparisons.reduce((n, c) => n + c.violations.length, 0) +
    report.incompatiblePolicyViolations +
    report.versionTransitionPolicyViolations;
  const changes = report.comparisons.reduce((n, c) => n + c.changes.length, 0);
  const unknownChanges = report.comparisons.reduce(
    (n, c) => n + c.unknownDrift,
    0,
  );
  const unknownHistoryChanges = report.health.reduce(
    (n, h) => n + h.historicalUnknownDrift,
    0,
  );
  const historicalChanges = report.health.reduce(
    (n, h) => n + h.historicalDrift + h.historicalUnknownDrift,
    0,
  );
  const blockedObservations = report.health.reduce(
    (n, h) => n + h.observations.filter((o) => o.violations.length > 0).length,
    0,
  );
  return {
    schemaVersion: 1,
    kind: "persistivo-enterprise-gate",
    portfolioSha256: report.portfolioSha256,
    policySha256: report.policySha256,
    inputPolicySha256: report.inputPolicySha256,
    verdict: report.verdict,
    projects: report.projects,
    snapshots: report.snapshots,
    violations,
    changes,
    unknownChanges,
    unknownHistoryChanges,
    historicalChanges,
    blockedObservations,
    incompatibleComparisons: report.incompatible.length,
    versionTransitions: report.versionTransitions.length,
    release: "INCONCLUSIVE",
    publicationAuthorized: false,
    executable: false,
    provenance: "external-unverified",
  };
}

/** CI report for declared metadata. No unverified case is presented as a pass. */
export function enterpriseJUnit(
  report: Awaited<ReturnType<typeof enterpriseReview>>,
) {
  const gate = enterpriseGate(report);
  const cases: string[] = [];
  let failures = 0,
    skipped = 0;
  const append = (name: string, violations: readonly string[]) => {
    if (violations.length) {
      failures++;
      cases.push(
        '<testcase classname="persistivo.enterprise" name="' +
          name +
          '"><failure message="' +
          violations.join(",") +
          '"/></testcase>',
      );
    } else {
      skipped++;
      cases.push(
        '<testcase classname="persistivo.enterprise" name="' +
          name +
          '"><skipped message="Declared metadata is unverified"/></testcase>',
      );
    }
  };
  report.health.forEach((h, i) => append("health-" + (i + 1), h.violations));
  report.comparisons.forEach((c, i) =>
    append("comparison-" + (i + 1), c.violations),
  );
  report.incompatible.forEach((_, i) =>
    append(
      "incompatible-" + (i + 1),
      report.incompatiblePolicyViolations ? ["version-mismatch"] : [],
    ),
  );
  report.versionTransitions.forEach((_, i) =>
    append(
      "version-transition-" + (i + 1),
      report.versionTransitionPolicyViolations ? ["version-mismatch"] : [],
    ),
  );
  // Separate release gate ensures a consumer cannot interpret zero failures as approval.
  cases.push(
    '<testcase classname="persistivo.enterprise" name="release"><error message="No release authority"/></testcase>',
  );
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="persistivo.enterprise" tests="' +
    cases.length +
    '" failures="' +
    failures +
    '" skipped="' +
    skipped +
    '" errors="1"><properties><property name="policySha256" value="' +
    gate.policySha256 +
    '"/><property name="portfolioSha256" value="' +
    gate.portfolioSha256 +
    '"/></properties>' +
    cases.join("") +
    "</testsuite>\n"
  );
}
