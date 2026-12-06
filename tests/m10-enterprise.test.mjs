import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  compareEnterpriseSnapshots,
  reviewEnterprisePortfolio,
} from "../dist/packages/core/src/enterprise-intelligence.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const d = (c) => c.repeat(64),
  hash = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const base = {
  schemaVersion: 1,
  kind: "persistivo-enterprise-snapshot",
  projectSha256: d("a"),
  scopeSha256: d("b"),
  engine: "mongodb",
  version: "8.0.1",
  environment: "development",
  capturedAt: "2026-12-01T00:00:00.000Z",
  coverage: "declared-complete",
  objects: [
    { identitySha256: d("c"), definitionSha256: d("d"), dependencies: [] },
    {
      identitySha256: d("e"),
      definitionSha256: d("f"),
      dependencies: [d("c")],
    },
  ],
  findings: [],
};
const next = {
  ...base,
  capturedAt: "2026-12-02T00:00:00.000Z",
  objects: [{ ...base.objects[0], definitionSha256: d("1") }, base.objects[1]],
  findings: [{ identitySha256: d("2"), severity: "critical" }],
};
const body = {
  schemaVersion: 1,
  kind: "persistivo-organization-policy",
  maxCritical: 0,
  maxHigh: 1,
  maxDrift: 0,
  requireComplete: true,
};
const policy = { ...body, policySha256: hash(body) };
const portfolio = {
  schemaVersion: 1,
  kind: "persistivo-enterprise-portfolio",
  snapshots: [base, next, { ...next, environment: "staging" }],
};
test("enterprise comparison preserves scope, propagation, unknown and review-only remediation", () => {
  const review = compareEnterpriseSnapshots(base, next);
  assert.deepEqual(review.impacted, [d("c"), d("e")]);
  assert.equal(review.regressions.length, 1);
  assert.equal(review.remediation[0].requiresApproval, true);
  assert.equal(
    compareEnterpriseSnapshots(base, {
      ...next,
      coverage: "partial",
      objects: [],
    }).changes[0].kind,
    "unknown",
  );
  assert.throws(() =>
    compareEnterpriseSnapshots(base, { ...next, scopeSha256: d("9") }),
  );
  assert.throws(() => compareEnterpriseSnapshots(base, base));
  assert.equal(reviewEnterprisePortfolio(portfolio, policy).verdict, "BLOCKED");
});
test("enterprise CLI uses digest-bound policy, bounded local input and review-only export", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-enterprise-")),
  );
  try {
    await writeFile(join(root, "portfolio.json"), JSON.stringify(portfolio));
    await writeFile(join(root, "policy.json"), JSON.stringify(policy));
    const report = await dispatch([
      "enterprise-review",
      root,
      "portfolio.json",
      "policy.json",
    ]);
    assert.equal(report.code, 4);
    assert.equal(report.stderr, "");
    assert.equal(JSON.parse(report.stdout).projects, 1);
    assert.equal(JSON.parse(report.stdout).executable, false);
    assert.match(
      (
        await dispatch([
          "enterprise-review",
          root,
          "portfolio.json",
          "policy.json",
          "markdown",
        ])
      ).stdout,
      /no execution or release authority/,
    );
    await writeFile(
      join(root, "policy.json"),
      JSON.stringify({ ...policy, maxCritical: 99 }),
    );
    assert.equal(
      (
        await dispatch([
          "enterprise-review",
          root,
          "portfolio.json",
          "policy.json",
        ])
      ).stderr,
      "ENTERPRISE_REVIEW_BLOCKED\n",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("strict portfolio coverage includes historical and environment comparisons", () => {
  const partial = { ...base, coverage: "partial", objects: [] };
  const latest = { ...next, findings: [] };
  const strict = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [partial, latest] },
    policy,
  );
  assert.equal(strict.verdict, "BLOCKED");
  assert.deepEqual(strict.health[0].violations, ["history-coverage"]);
  assert.equal(strict.health[0].unknownDrift, 2);
  const cross = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [base, { ...latest, environment: "staging" }] },
    policy,
  );
  assert.equal(cross.verdict, "BLOCKED");
  assert.deepEqual(cross.comparisons[0].violations, ["drift-limit"]);
  assert.equal(cross.comparisons[0].verdict, "BLOCKED");
  assert.ok(cross.health.every((h) => h.violations.length === 0));
});

test("enterprise gate, impact and remediation are presented in all Control Center locales", async () => {
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const { assertOperationCoverage } = await import(
    "../dist/packages/ui/src/operation-groups.js"
  );
  const { actionView } = await import(
    "../dist/packages/ui/src/product-navigation.js"
  );
  assertOperationCoverage();
  assert.equal(actionView("enterpriseHarnessConfig"), "settings");
  const report = reviewEnterprisePortfolio(portfolio, policy);
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const view = projectProductResult(locale, "enterpriseReview", report);
    assert.ok(
      view.tables.some((t) =>
        t.rows.some((row) => row.includes("review-change")),
      ),
    );
    assert.ok(
      view.tables.some((t) =>
        t.rows.some((row) => row.includes("critical-limit")),
      ),
    );
    const gate = projectProductResult(locale, "enterpriseGate", {
      kind: "persistivo-enterprise-gate",
      verdict: "BLOCKED",
      violations: 3,
    });
    assert.ok(gate.metrics.some((row) => row[1] === 3));
  }
});

test("enterprise policy exposes incompatible environment versions and historical totals", () => {
  const staged = { ...next, environment: "staging", version: "8.0.2" };
  const review = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [base, next, staged] },
    policy,
  );
  assert.equal(review.incompatible.length, 1);
  assert.equal(review.incompatiblePolicyViolations, 1);
  assert.equal(review.incompatible[0].reason, "version-mismatch");
  assert.equal(
    review.health.find((h) => h.environment === "development").historicalDrift,
    1,
  );
  assert.equal(review.verdict, "BLOCKED");
});
test("enterprise JUnit includes failures and cannot grant release authority", async () => {
  const { enterpriseJUnit } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  const report = {
    ...reviewEnterprisePortfolio(portfolio, policy),
    portfolioSha256: d("e"),
    inputPolicySha256: d("f"),
  };
  const xml = enterpriseJUnit(report);
  assert.match(xml, /<failure message=/);
  assert.match(xml, /errors="1"/);
  assert.match(xml, /No release authority/);
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-enterprise-junit-")),
  );
  try {
    await writeFile(join(root, "portfolio.json"), JSON.stringify(portfolio));
    await writeFile(join(root, "policy.json"), JSON.stringify(policy));
    const out = await dispatch([
      "enterprise-review",
      root,
      "portfolio.json",
      "policy.json",
      "junit",
    ]);
    assert.equal(out.code, 4);
    assert.match(out.stdout, /<testsuite name="persistivo.enterprise"/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("cross-environment comparisons never substitute historical versions for current versions", () => {
  const upgraded = {
    ...next,
    version: "8.0.2",
    capturedAt: "2026-12-03T00:00:00.000Z",
  };
  const staged = { ...next, environment: "staging" };
  const result = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [base, next, upgraded, staged] },
    policy,
  );
  assert.equal(result.comparisons.length, 0);
  assert.equal(result.incompatible.length, 1);
  assert.equal(result.incompatible[0].fromVersion, "8.0.2");
  assert.equal(result.incompatible[0].toVersion, "8.0.1");
  assert.ok(
    result.health.some(
      (h) => h.version === "8.0.1" && h.environment === "development",
    ),
  );
  assert.throws(
    () =>
      reviewEnterprisePortfolio(
        { ...portfolio, snapshots: [next, { ...next, version: "8.0.2" }] },
        policy,
      ),
    /ENTERPRISE_CURRENT_VERSION_AMBIGUOUS/,
  );
});

test("finding changes distinguish observed severity transitions from incomplete inventories", () => {
  const initial = {
    ...base,
    coverage: "partial",
    findings: [
      { identitySha256: d("3"), severity: "high" },
      { identitySha256: d("4"), severity: "high" },
      { identitySha256: d("5"), severity: "low" },
    ],
  };
  const after = {
    ...next,
    coverage: "partial",
    findings: [
      { identitySha256: d("2"), severity: "critical" },
      { identitySha256: d("4"), severity: "low" },
      { identitySha256: d("5"), severity: "critical" },
    ],
  };
  const review = compareEnterpriseSnapshots(initial, after);
  assert.deepEqual(
    review.regressions.map((f) => f.identitySha256),
    [d("5")],
  );
  assert.deepEqual(
    review.resolutions.map((f) => f.identitySha256),
    [d("4")],
  );
  assert.deepEqual(
    review.unknownFindings.map((f) => f.identitySha256),
    [d("2"), d("3")],
  );
  assert.deepEqual(
    review.findingChanges.map((f) => f.change),
    ["unknown", "unknown", "reduced", "escalated"],
  );
});
test("unresolved dependencies propagate impact without treating newly present references as missing", () => {
  const newObject = {
    identitySha256: d("7"),
    definitionSha256: d("8"),
    dependencies: [],
  };
  const added = { ...next, objects: [...next.objects, newObject] };
  assert.deepEqual(
    compareEnterpriseSnapshots(base, added).unknownDependencies,
    [],
  );
  const broken = {
    ...next,
    objects: [{ ...next.objects[1], dependencies: [d("9")] }],
    findings: [],
  };
  const review = compareEnterpriseSnapshots(base, broken);
  assert.deepEqual(review.unknownDependencies, [d("9")]);
  assert.ok(review.impacted.includes(d("e")));
  const report = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [broken] },
    policy,
  );
  assert.ok(report.health[0].violations.includes("dependency-coverage"));
  assert.equal(report.verdict, "BLOCKED");
});

test("absence is interpreted using the coverage of the snapshot where it occurs", () => {
  const first = {
    ...base,
    findings: [{ identitySha256: d("3"), severity: "high" }],
  };
  const partial = {
    ...next,
    coverage: "partial",
    objects: [
      { identitySha256: d("7"), definitionSha256: d("8"), dependencies: [] },
    ],
    findings: [{ identitySha256: d("4"), severity: "critical" }],
  };
  const comparison = compareEnterpriseSnapshots(first, partial);
  assert.equal(comparison.complete, false);
  assert.equal(
    comparison.changes.find((c) => c.identitySha256 === d("7")).kind,
    "added",
  );
  assert.equal(
    comparison.changes.find((c) => c.identitySha256 === d("c")).kind,
    "unknown",
  );
  assert.equal(
    comparison.findingChanges.find((c) => c.identitySha256 === d("4")).change,
    "introduced",
  );
  assert.equal(
    comparison.findingChanges.find((c) => c.identitySha256 === d("3")).change,
    "unknown",
  );

  const full = { ...first, capturedAt: "2026-12-03T00:00:00.000Z" };
  const reverse = compareEnterpriseSnapshots(partial, full);
  assert.equal(reverse.complete, false);
  assert.equal(
    reverse.changes.find((c) => c.identitySha256 === d("7")).kind,
    "removed",
  );
  assert.equal(
    reverse.changes.find((c) => c.identitySha256 === d("c")).kind,
    "unknown",
  );
  assert.equal(
    reverse.findingChanges.find((c) => c.identitySha256 === d("4")).change,
    "resolved",
  );
  assert.equal(
    reverse.findingChanges.find((c) => c.identitySha256 === d("3")).change,
    "unknown",
  );
});

test("historical version transitions are explicit even without another environment", async () => {
  const upgraded = {
    ...base,
    version: "8.0.2",
    capturedAt: "2026-12-03T00:00:00.000Z",
  };
  const rollback = { ...base, capturedAt: "2026-12-04T00:00:00.000Z" };
  const input = { ...portfolio, snapshots: [rollback, upgraded, base] };
  const report = reviewEnterprisePortfolio(input, policy);
  assert.deepEqual(
    report.versionTransitions.map((t) => [t.fromVersion, t.toVersion]),
    [
      ["8.0.1", "8.0.2"],
      ["8.0.2", "8.0.1"],
    ],
  );
  assert.equal(report.versionTransitionPolicyViolations, 2);
  assert.equal(report.verdict, "BLOCKED");
  const { enterpriseGate, enterpriseJUnit, enterpriseMarkdown } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  const bound = {
    ...report,
    portfolioSha256: d("e"),
    inputPolicySha256: d("f"),
  };
  assert.equal(enterpriseGate(bound).versionTransitions, 2);
  assert.ok(enterpriseGate(bound).violations >= 2);
  assert.match(enterpriseJUnit(bound), /version-transition-1/);
  assert.match(enterpriseMarkdown(bound), /Historical version transitions/);
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(locale, "enterpriseReview", report).tables.some(
        (t) => t.rows.some((r) => r.includes("8.0.2")),
      ),
    );
  assert.throws(
    () =>
      reviewEnterprisePortfolio(
        {
          ...portfolio,
          snapshots: [upgraded, base, { ...base, version: "8.0.3" }],
        },
        policy,
      ),
    /ENTERPRISE_CURRENT_VERSION_AMBIGUOUS/,
  );
});

test("rollback to an earlier engine version starts a new comparison epoch", async () => {
  const upgrade = {
    ...next,
    version: "8.0.2",
    capturedAt: "2026-12-03T00:00:00.000Z",
  };
  const rollback = { ...next, capturedAt: "2026-12-04T00:00:00.000Z" };
  const after = { ...base, capturedAt: "2026-12-05T00:00:00.000Z" };
  const report = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [after, upgrade, base, rollback, next] },
    policy,
  );
  assert.equal(report.health.length, 3);
  assert.equal(report.health.filter((h) => h.currentVersion).length, 1);
  const current = report.health.find((h) => h.currentVersion);
  assert.equal(current.epochStartedAt, rollback.capturedAt);
  assert.equal(current.history.length, 1);
  assert.equal(current.history[0].fromCapturedAt, rollback.capturedAt);
  assert.equal(current.history[0].toCapturedAt, after.capturedAt);
  assert.equal(report.versionTransitions.length, 2);
  const earlier = report.health.find(
    (h) => h.epochStartedAt === base.capturedAt,
  );
  assert.equal(earlier.history.length, 1);
  assert.equal(earlier.history[0].toCapturedAt, next.capturedAt);
  const { enterpriseMarkdown } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  const markdown = enterpriseMarkdown({
    ...report,
    portfolioSha256: d("e"),
    inputPolicySha256: d("f"),
  });
  assert.match(markdown, /Epoch start/);
  assert.match(markdown, /historical/);
  assert.match(markdown, new RegExp(base.scopeSha256));
});

test("a later unchanged snapshot cannot erase an earlier drift policy violation", () => {
  const changed = { ...next, findings: [] };
  const unchanged = { ...changed, capturedAt: "2026-12-03T00:00:00.000Z" };
  const review = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [base, changed, unchanged] },
    policy,
  );
  assert.equal(review.health[0].drift, 0);
  assert.equal(review.health[0].historicalDrift, 1);
  assert.ok(review.health[0].violations.includes("drift-limit"));
  assert.equal(review.verdict, "BLOCKED");
  const relaxed = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [base, changed, unchanged] },
    { ...policy, maxDrift: 1 },
  );
  assert.equal(relaxed.verdict, "INCONCLUSIVE");
});

test("extended ISO years cannot corrupt chronological ordering of portfolio epochs", () => {
  for (const capturedAt of [
    "+010000-01-01T00:00:00.000Z",
    "-000001-01-01T00:00:00.000Z",
  ]) {
    assert.throws(
      () =>
        reviewEnterprisePortfolio(
          { ...portfolio, snapshots: [{ ...base, capturedAt }] },
          policy,
        ),
      /ENTERPRISE_TIME/,
    );
  }
});

test("enterprise policy cannot hide known critical or high violations behind a later clean snapshot", async () => {
  const severe = {
    ...base,
    findings: [
      { identitySha256: d("3"), severity: "critical" },
      { identitySha256: d("4"), severity: "high" },
    ],
  };
  const clean = { ...base, capturedAt: "2026-12-02T00:00:00.000Z" };
  const report = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [severe, clean] },
    { ...policy, maxHigh: 0 },
  );
  const health = report.health[0];
  assert.equal(health.critical, 0);
  assert.equal(health.high, 0);
  assert.equal(health.historicalCriticalMax, 1);
  assert.equal(health.historicalHighMax, 1);
  assert.deepEqual(health.observations[0].violations, [
    "critical-limit",
    "high-limit",
  ]);
  assert.equal(health.observations[1].verdict, "INCONCLUSIVE");
  assert.equal(report.verdict, "BLOCKED");
  const { enterpriseGate, enterpriseMarkdown, enterpriseJUnit } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  const bound = {
    ...report,
    portfolioSha256: d("e"),
    inputPolicySha256: d("f"),
  };
  assert.equal(enterpriseGate(bound).blockedObservations, 1);
  assert.equal(enterpriseGate(bound).violations, 2);
  assert.match(enterpriseMarkdown(bound), /Policy observations by snapshot/);
  assert.match(enterpriseJUnit(bound), /critical-limit,high-limit/);
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(locale, "enterpriseReview", report).tables.some(
        (t) =>
          t.rows.some(
            (r) => r.includes(severe.capturedAt) && r.includes("BLOCKED"),
          ),
      ),
    );
});

test("historical missing dependencies are attributed to the exact blocked observation", async () => {
  const missing = {
    ...base,
    objects: [{ ...base.objects[0], dependencies: [d("9")] }],
    findings: [],
  };
  const repaired = {
    ...missing,
    capturedAt: "2026-12-03T00:00:00.000Z",
    objects: [{ ...missing.objects[0], dependencies: [] }],
  };
  const report = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [missing, repaired] },
    { ...policy, maxDrift: 100 },
  );
  const health = report.health[0];
  assert.deepEqual(health.observations[0].unresolvedDependencies, [d("9")]);
  assert.equal(health.observations[0].verdict, "BLOCKED");
  assert.deepEqual(health.observations[1].unresolvedDependencies, []);
  assert.equal(health.observations[1].verdict, "INCONCLUSIVE");
  assert.deepEqual(health.violations, ["dependency-coverage"]);
  const { enterpriseGate } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  assert.equal(
    enterpriseGate({
      ...report,
      portfolioSha256: d("a"),
      inputPolicySha256: d("b"),
    }).blockedObservations,
    1,
  );
});

test("incompatible versions retain exact scope and observation times", async () => {
  const stage = { ...next, environment: "staging", version: "8.0.2" };
  const report = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [base, stage] },
    policy,
  );
  const mismatch = report.incompatible[0];
  assert.equal(mismatch.scopeSha256, base.scopeSha256);
  assert.equal(mismatch.fromCapturedAt, base.capturedAt);
  assert.equal(mismatch.toCapturedAt, stage.capturedAt);
  const { enterpriseMarkdown } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  assert.ok(
    enterpriseMarkdown({
      ...report,
      portfolioSha256: d("a"),
      inputPolicySha256: d("b"),
    }).includes(stage.version + " / " + stage.capturedAt),
  );
});

test("enterprise unresolved edges retain each consumer and exact observation side", async () => {
  const missing = {
    ...base,
    objects: base.objects.map((o) => ({ ...o, dependencies: [d("9")] })),
  };
  const repaired = { ...next, findings: [] };
  const comparison = compareEnterpriseSnapshots(missing, repaired);
  assert.deepEqual(comparison.unknownDependencies, [d("9")]);
  assert.deepEqual(comparison.unresolvedDependencyEdges, [
    {
      objectSha256: d("c"),
      dependencySha256: d("9"),
      side: "before",
    },
    {
      objectSha256: d("e"),
      dependencySha256: d("9"),
      side: "before",
    },
  ]);
  const report = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [missing, repaired] },
    { ...policy, maxDrift: 100 },
  );
  assert.equal(
    report.health[0].observations[0].unresolvedDependencyEdges.length,
    2,
  );
  assert.deepEqual(
    report.health[0].observations[1].unresolvedDependencyEdges,
    [],
  );
  const { enterpriseMarkdown } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  assert.ok(
    enterpriseMarkdown({
      ...report,
      portfolioSha256: d("a"),
      inputPolicySha256: d("b"),
    }).includes(d("e") + " → " + d("9")),
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(locale, "enterpriseReview", report).tables.some(
        (t) =>
          t.rows.some(
            (row) =>
              row.includes(d("e")) &&
              row.includes(d("9")) &&
              row.includes(missing.capturedAt),
          ),
      ),
    );
});

test("a complete observation after a partial baseline cannot imply complete history", () => {
  const partial = { ...base, coverage: "partial" };
  const complete = { ...next, findings: [] };
  const report = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [partial, complete] },
    { ...policy, maxDrift: 100 },
  );
  assert.deepEqual(report.health[0].observations[0].violations, ["coverage"]);
  assert.deepEqual(report.health[0].observations[1].violations, [
    "history-coverage",
  ]);
  assert.deepEqual(report.health[0].violations, ["history-coverage"]);
  assert.equal(report.verdict, "BLOCKED");
});

test("SQL Server component-only enterprise drift retains legacy digest compatibility", async () => {
  const { projectEnterpriseCatalog } = await import(
    "../dist/packages/adapters/src/enterprise-snapshot.js"
  );
  const raw = {
    schemaVersion: 1,
    kind: "sqlserver-metadata-projection",
    version: "16.0.1000.6",
    scopeSha256: d("a"),
    coverage: "partial",
    omissions: ["BUSINESS_ROWS", "RAW_NAMES"],
    objects: [
      {
        identitySha256: d("b"),
        definitionSha256: d("c"),
        dependencies: [],
        components: [
          { kind: "table", identitySha256: d("d"), definitionSha256: d("e") },
          { kind: "column", identitySha256: d("f"), definitionSha256: d("1") },
        ],
      },
    ],
  };
  const capture = (catalog, date) =>
    projectEnterpriseCatalog(catalog, d("9"), "development", date);
  const a = capture(raw, base.capturedAt);
  const changed = structuredClone(raw);
  changed.objects[0].components[1].definitionSha256 = d("2");
  const b = capture(changed, next.capturedAt);
  assert.equal(a.objects[0].definitionSha256, b.objects[0].definitionSha256);
  const report = compareEnterpriseSnapshots(a, b);
  assert.deepEqual(report.changes[0].components, ["component-metadata"]);
  const legacy = structuredClone(raw);
  delete legacy.objects[0].components;
  const historical = capture(legacy, base.capturedAt);
  const comparison = compareEnterpriseSnapshots(historical, b);
  assert.deepEqual(comparison.changes, []);
  assert.deepEqual(comparison.unknownComponentCoverage, [d("b")]);
  assert.deepEqual(comparison.impacted, [d("b")]);
  assert.equal(comparison.remediation[0].action, "collect-metadata");
  assert.equal(comparison.executable, false);
});

test("strict enterprise coverage rejects asymmetric component metadata even with complete object inventories", () => {
  const first = { ...base, engine: "sqlserver", version: "16.0.1000.6" };
  const second = {
    ...first,
    capturedAt: next.capturedAt,
    objects: first.objects.map((o) => ({ ...o, componentSha256: d("8") })),
  };
  const comparison = compareEnterpriseSnapshots(first, second);
  assert.equal(comparison.complete, false);
  assert.equal(comparison.changes.length, 0);
  assert.deepEqual(comparison.unknownComponentCoverage, [d("c"), d("e")]);
  const report = reviewEnterprisePortfolio(
    { ...portfolio, snapshots: [first, second] },
    policy,
  );
  assert.ok(report.health[0].violations.includes("history-coverage"));
  assert.equal(report.verdict, "BLOCKED");
});
