import assert from "node:assert/strict";
import { test } from "node:test";
import {
  evaluateStaticGate,
  parseStaticBaseline,
} from "../dist/packages/core/src/static-policy-gate.js";
import {
  riskAlternatives,
  riskGuidance,
} from "../dist/packages/core/src/risk-guidance.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { RULE_VERSION } from "../dist/packages/core/src/risk-rules.js";

const h = (c) => c.repeat(64);
const scope = h("a");
const finding = (key, extra = {}) => ({
  key: h(key),
  severity: "high",
  waived: false,
  nonWaivable: false,
  ...extra,
});

test("static strict and regression-only gates never grant release authority", () => {
  const existing = finding("b");
  const strict = evaluateStaticGate("strict", scope, [existing], false);
  assert.equal(strict.verdict, "FAIL");
  const regression = evaluateStaticGate(
    "regression-only",
    scope,
    [existing],
    false,
    strict.baseline,
  );
  assert.equal(regression.verdict, "PASS");
  assert.equal(regression.existing, 1);
  assert.equal(regression.release, "INCONCLUSIVE");
  assert.equal(regression.executable, false);
  const introduced = evaluateStaticGate(
    "regression-only",
    scope,
    [existing, finding("c")],
    false,
    strict.baseline,
  );
  assert.equal(introduced.verdict, "FAIL");
  assert.equal(introduced.introduced, 1);
});

test("critical and protected findings cannot pass even when waived or existing", () => {
  for (const patch of [{ severity: "critical" }, { nonWaivable: true }]) {
    const f = finding("b", { ...patch, waived: true });
    const baseline = evaluateStaticGate("strict", scope, [f], false).baseline;
    const gate = evaluateStaticGate(
      "regression-only",
      scope,
      [f],
      false,
      baseline,
    );
    assert.equal(gate.verdict, "FAIL");
    assert.equal(gate.waived, 0);
  }
  assert.equal(
    evaluateStaticGate("strict", scope, [finding("b", { waived: true })], false)
      .verdict,
    "PASS",
  );
});

test("missing, stale, ambiguous or malformed evidence cannot pass", () => {
  assert.equal(
    evaluateStaticGate("regression-only", scope, [], false).verdict,
    "INCONCLUSIVE",
  );
  const baseline = evaluateStaticGate("strict", scope, [], false).baseline;
  for (const stale of [
    { ...baseline, scopeSha256: h("f") },
    { ...baseline, ruleVersion: "0.0.0" },
  ])
    assert.equal(
      evaluateStaticGate("regression-only", scope, [], false, stale).verdict,
      "INCONCLUSIVE",
    );
  assert.equal(baseline.ruleVersion, RULE_VERSION);
  assert.equal(
    evaluateStaticGate("strict", scope, [], true).verdict,
    "INCONCLUSIVE",
  );
  const duplicate = finding("b", { waived: true });
  assert.equal(
    evaluateStaticGate("strict", scope, [duplicate, duplicate], false).verdict,
    "INCONCLUSIVE",
  );
  assert.throws(() =>
    parseStaticBaseline({ ...baseline, findings: [h("b"), h("b")] }),
  );
  assert.throws(() => parseStaticBaseline({ ...baseline, sql: "CANARY" }));
});

test("manual checks remain fixed and localized in the product view", () => {
  assert.deepEqual(riskGuidance("DDL-002"), [
    "conversion",
    "range",
    "precision",
    "truncation",
  ]);
  assert.deepEqual(riskGuidance("constructor"), []);
  assert.deepEqual(riskAlternatives("DDL-002"), [
    "shadowColumn",
    "verifiedRecovery",
  ]);
  assert.deepEqual(riskAlternatives("constructor"), []);
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const value = {
      report: {
        migrations: [
          {
            findings: [
              { id: "DDL-002", severity: "high", sql: "CANARY", line: 1 },
            ],
          },
        ],
      },
      staticGate: evaluateStaticGate("strict", scope, [finding("b")], false),
    };
    const result = projectProductResult(locale, "engineProject", value);
    assert.ok(
      result.tables.some((t) =>
        t.rows.some(
          (r) =>
            r[0] === "DDL-002" &&
            typeof r[1] === "string" &&
            r[1].includes("; ") &&
            typeof r[2] === "string" &&
            r[2].includes("; "),
        ),
      ),
    );
    assert.ok(result.metrics.some(([, v]) => v === "FAIL"));
    assert.doesNotMatch(JSON.stringify(result), /CANARY/);
  }
});

test("an incomplete baseline cannot authorize a regression-only static gate", () => {
  const baseline = evaluateStaticGate("strict", scope, [], true).baseline;
  assert.equal(baseline.complete, false);
  assert.equal(
    evaluateStaticGate("regression-only", scope, [], false, baseline).verdict,
    "INCONCLUSIVE",
  );
});

test("regression-only cannot grandfather a formerly waived high finding", () => {
  const active = finding("b", { waived: true });
  const baseline = evaluateStaticGate(
    "strict",
    scope,
    [active],
    false,
  ).baseline;
  assert.equal(baseline.schemaVersion, 2);
  assert.deepEqual(baseline.waivedFindings, [h("b")]);
  const revoked = evaluateStaticGate(
    "regression-only",
    scope,
    [finding("b")],
    false,
    baseline,
  );
  assert.equal(revoked.verdict, "FAIL");
  assert.equal(revoked.revokedWaivers, 1);
  assert.ok(revoked.reasons.includes("WAIVER_NO_LONGER_ACTIVE"));
  assert.equal(
    evaluateStaticGate("regression-only", scope, [active], false, baseline)
      .verdict,
    "PASS",
  );
  const { waivedFindings, ...legacy } = baseline;
  assert.equal(
    evaluateStaticGate("regression-only", scope, [], false, {
      ...legacy,
      schemaVersion: 1,
    }).verdict,
    "INCONCLUSIVE",
  );
  assert.throws(() =>
    parseStaticBaseline({ ...baseline, waivedFindings: [h("c")] }),
  );
  assert.throws(() =>
    parseStaticBaseline({ ...baseline, waivedFindings: [h("b"), h("b")] }),
  );
});
