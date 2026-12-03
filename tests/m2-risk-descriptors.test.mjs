import assert from "node:assert/strict";
import { test } from "node:test";
import { riskDescriptor } from "../dist/packages/core/src/risk-descriptors.js";
import {
  staticRisks,
  RULE_VERSION,
} from "../dist/packages/core/src/risk-rules.js";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import { inspectMysql } from "../dist/packages/core/src/relational-lexical.js";
import { relationalRisks } from "../dist/packages/core/src/relational-risk.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";

const hash = "a".repeat(64);
test("versioned descriptors distinguish syntax from contextual risk", () => {
  const findings = [
    ...staticRisks(summarizeGrammar("DROP TABLE t; SELECT 1;"), hash),
    ...relationalRisks(inspectMysql("ALTER TABLE t ENGINE=InnoDB;"), hash),
  ];
  assert.ok(findings.length >= 3);
  for (const finding of findings) {
    const descriptor = riskDescriptor(finding);
    assert.equal(descriptor.ruleVersion, RULE_VERSION);
    assert.equal(descriptor.confidence, finding.confidence);
    assert.equal(descriptor.rationale, finding.rationale);
  }
  assert.equal(findings[0].confidence, "explicit-syntax");
  assert.equal(findings[1].confidence, "unknown-grammar");
  assert.equal(riskDescriptor({ ...findings[0], rationale: "CANARY" }), null);
  assert.equal(riskDescriptor({ ...findings[0], ruleVersion: "0.0.0" }), null);
  const projected = projectProductResult("en", "engineAnalyze", {
    migrations: [
      { findings: [...findings, { ...findings[0], rationale: "CANARY" }] },
    ],
  });
  assert.ok(
    projected.tables.some((t) =>
      t.rows.some((r) => r.includes("explicit-syntax")),
    ),
  );
  assert.doesNotMatch(JSON.stringify(projected), /CANARY/);
});
