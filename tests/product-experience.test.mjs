import test from "node:test";
import assert from "node:assert/strict";
import {
  projectProductResult,
  tableCopy,
  localizeProductResult,
} from "../dist/packages/ui/src/product-result.js";
import { render } from "../dist/packages/ui/src/panel.js";
import {
  onboardingConfig,
  defaultVersions,
} from "../dist/packages/extension/src/onboarding.js";

for (const locale of ["en", "es-AR", "pt-BR"]) {
  test("central engine results are bounded and redacted: " + locale, () => {
    const result = projectProductResult(locale, "engineAnalyze", {
      profile: { family: "mysql", version: "8.4.4" },
      migrations: Array.from({ length: 201 }, (_, i) => ({
        ordinal: i + 1,
        name: "migration.sql",
        sha256: "a".repeat(64),
        inspection: { status: "partial" },
        password: "CANARY_SECRET",
        findings: [
          {
            id: "DDL-001",
            severity: "critical",
            line: 1,
            column: 2,
            sql: "CANARY_SECRET",
          },
        ],
      })),
      dependencies: { edges: [{ from: 1, to: 2, kind: "forward" }] },
      totalStatements: 201,
    });
    assert.equal(result.tables[0].rows.length, 200);
    assert.equal(result.tables[0].truncated, true);
    assert.ok(
      result.tables.some((t) => t.title === tableCopy[locale].dependencies),
    );
    assert.ok(!JSON.stringify(result).includes("CANARY_SECRET"));
    const html = render(locale, { kind: "product", result }, "a".repeat(32));
    assert.ok(html.includes(tableCopy[locale].notice));
    assert.ok(html.includes(tableCopy[locale].truncated));
    assert.ok(html.includes('scope="col"'));
    assert.ok(!html.includes("CANARY_SECRET"));
  });
  test("runtime claims cannot promote release: " + locale, () => {
    const r = projectProductResult(locale, "relationalRehearse", {
      engine: "sqlite",
      version: "3.49.1",
      result: "PASS",
      release: "PASS",
      cleanup: "CLEANED",
      backupVerified: true,
      stages: [
        {
          stage: "up",
          result: "PASS",
          elapsedMs: 10,
          checks: [{ id: "count", actual: 3, result: "PASS" }],
        },
      ],
    });
    assert.deepEqual(
      r.metrics.find((x) => x[0] === tableCopy[locale].release),
      [tableCopy[locale].release, "INCONCLUSIVE"],
    );
    assert.ok(r.tables.some((t) => t.title === tableCopy[locale].stages));
    assert.ok(r.tables.some((t) => t.title === tableCopy[locale].findings));
  });
  test(
    "busy UI exposes cancel but never exposes project markup: " + locale,
    () => {
      const html = render(locale, { kind: "busy" }, "a".repeat(32), {
        project: "<script>CANARY</script>",
        cancelling: true,
      });
      assert.ok(html.includes("&lt;script&gt;CANARY&lt;/script&gt;"));
      assert.ok(html.includes('data-action="cancelOperation" disabled'));
      assert.ok(!html.includes("<script>CANARY"));
    },
  );
}
test("guided configuration matches the engine adapter directory contract", () => {
  for (const [engine, version] of Object.entries(defaultVersions))
    assert.deepEqual(onboardingConfig(engine, version, "migrations"), {
      schemaVersion: 1,
      engine,
      version,
      directory: "migrations",
      mode: "offline",
    });
  for (const dir of [
    "../migrations",
    "/tmp",
    "nested/migrations",
    "a\\b",
    ".",
    "",
    "x".repeat(81),
  ])
    assert.throws(() => onboardingConfig("sqlite", "3.49.1", dir));
  assert.throws(() => onboardingConfig("unknown", "1.0.0", "migrations"));
  assert.throws(() => onboardingConfig("mysql", "5.7.0", "migrations"));
});

test("compiled plans and comparisons display only allowlisted values and retain localization", () => {
  const plan = projectProductResult("en", "relationalPlan", {
    plan: {
      engine: "sqlite",
      version: "3.49.1",
      up: [{ sql: "CANARY", durability: "transactional" }],
      beforeChecks: [{ sql: "CANARY", expected: -5 }],
    },
  });
  assert.ok(
    plan.tables.some((t) => t.rows.some((r) => r.includes("transactional"))),
  );
  assert.ok(plan.tables.some((t) => t.rows.some((r) => r.includes(-5))));
  assert.ok(!JSON.stringify(plan).includes("CANARY"));
  const translated = localizeProductResult(plan, "es-AR");
  assert.ok(
    translated.tables.some((t) => t.title === "Operaciones planificadas"),
  );
  const comparison = projectProductResult("en", "relationalCompare", {
    stages: [
      {
        stage: "up",
        comparable: true,
        schemaEqual: false,
        dataEqual: true,
        leftResult: "PASS",
        rightResult: "FAIL",
      },
    ],
  });
  assert.ok(
    comparison.tables.some((t) =>
      t.rows.some((r) => r.includes(false) && r.includes("FAIL")),
    ),
  );
});

test("central errors expose fixed actionable text, not raw external errors", async () => {
  const { relationalFailure } = await import(
    "../dist/packages/core/src/relational-failure.js"
  );
  const { relationalFailureMessage } = await import(
    "../dist/packages/ui/src/relational-failure.js"
  );
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const reason = relationalFailure(Error("SERVER_METADATA_BLOCKED_TLS"));
    assert.equal(reason, "TLS");
    const html = render(locale, { kind: "failed", reason }, "a".repeat(32));
    assert.ok(html.includes(relationalFailureMessage(locale, reason)));
    const blocked = render(
      locale,
      {
        kind: "failed",
        reason: relationalFailure(Error("password=SECRET_CANARY")),
      },
      "a".repeat(32),
    );
    assert.ok(!blocked.includes("SECRET_CANARY"));
  }
});
