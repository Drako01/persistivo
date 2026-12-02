import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import { staticRisks } from "../dist/packages/core/src/risk-rules.js";
import { buildOfflineEvidence } from "../dist/packages/core/src/offline-evidence.js";
import {
  evidenceMarkdown,
  evidenceJUnit,
} from "../dist/packages/core/src/evidence-formats.js";
const sha256 = "a".repeat(64);
function fixture() {
  const sql = "DROP TABLE SECRET_CANARY; UPDATE t SET a=1;";
  const grammar = summarizeGrammar(sql);
  return {
    engine: { version: "16", password: "SECRET_CANARY" },
    migrations: [
      {
        name: "SECRET_CANARY",
        relativePath: "SECRET_CANARY",
        ordinal: 1,
        bytes: Buffer.byteLength(sql),
        sha256,
        grammar,
        findings: staticRisks(grammar, sha256),
        sql,
      },
    ],
    duplicates: [],
    gaps: [],
  };
}
test("explicit projection excludes raw SQL, names, paths and credentials", () => {
  const evidence = buildOfflineEvidence(fixture());
  assert.equal(evidence.verdict, "INCONCLUSIVE");
  assert.equal(evidence.executionStatus, "NOT_RUN");
  assert.equal(evidence.summary.severity.critical, 1);
  assert.equal(evidence.summary.files, 1);
  for (const output of [
    JSON.stringify(evidence),
    evidenceMarkdown(evidence),
    evidenceJUnit(evidence),
  ])
    assert.ok(!output.includes("SECRET_CANARY"));
});
test("evidence projection is deterministic", () =>
  assert.deepEqual(
    buildOfflineEvidence(fixture()),
    buildOfflineEvidence(fixture()),
  ));
test("forged findings and hashes fail closed", () => {
  for (const mutate of [
    (f) => (f.migrations[0].findings[0].rationale = "SECRET_CANARY"),
    (f) => (f.migrations[0].findings[0].span.end = 9999),
    (f) => (f.migrations[0].sha256 = "bad"),
    (f) => (f.migrations[0].findings[0].line = 2),
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => buildOfflineEvidence(f));
  }
});
test("JUnit mandatory offline gate reports error not pass", () => {
  const xml = evidenceJUnit(buildOfflineEvidence(fixture()));
  assert.match(xml, /errors="1"/);
  assert.match(xml, /<error type="INCONCLUSIVE"/);
});
test("unknown grammar stays inconclusive even without findings", () => {
  const f = fixture();
  f.migrations[0].grammar = summarizeGrammar("SELECT 'unclosed");
  f.migrations[0].findings = [];
  const e = buildOfflineEvidence(f);
  assert.equal(e.summary.unknownFiles, 1);
  assert.equal(e.verdict, "INCONCLUSIVE");
});
