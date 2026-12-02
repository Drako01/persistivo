import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import { staticRisks } from "../dist/packages/core/src/risk-rules.js";
import { buildOfflineEvidence } from "../dist/packages/core/src/offline-evidence.js";
import { importOfflineEvidence } from "../dist/packages/core/src/evidence-import.js";
export const makeEvidence = (
  entries = [{ ordinal: 1, sql: "DROP TABLE t;" }],
  version = "16",
) => {
  const migrations = entries.map(({ ordinal, sql }) => {
    const sha256 = createHash("sha256").update(sql).digest("hex"),
      grammar = summarizeGrammar(sql);
    return {
      ordinal,
      sha256,
      bytes: Buffer.byteLength(sql),
      grammar,
      findings: staticRisks(grammar, sha256),
    };
  });
  const duplicates = [
    ...new Set(
      entries
        .filter((e, i) => i && e.ordinal === entries[i - 1].ordinal)
        .map((e) => e.ordinal),
    ),
  ];
  const gaps = entries.flatMap((e, i) =>
    i && e.ordinal > entries[i - 1].ordinal + 1
      ? [{ after: entries[i - 1].ordinal, before: e.ordinal }]
      : [],
  );
  return buildOfflineEvidence({
    engine: { version },
    migrations,
    duplicates,
    gaps,
  });
};
test("strict import round trips supported export, including empty and unsupported SQL", () => {
  for (const entries of [
    [],
    [{ ordinal: 1, sql: "" }],
    [{ ordinal: 1, sql: "SELECT 'unclosed" }],
    [{ ordinal: 1, sql: "SELECT 1;" }],
    [
      { ordinal: 1, sql: "DROP TABLE t;" },
      { ordinal: 1, sql: "SELECT 1;" },
      { ordinal: 4, sql: "ALTER TABLE t ADD COLUMN x int;" },
    ],
  ]) {
    const e = makeEvidence(entries);
    assert.deepEqual(importOfflineEvidence(JSON.parse(JSON.stringify(e))), e);
  }
});
const mutations = [
  (e) => (e.password = "SECRET_CANARY"),
  (e) => (e.verdict = "PASS"),
  (e) => (e.executable = true),
  (e) => (e.targetKind = "owned-disposable"),
  (e) => (e.executionStatus = "completed"),
  (e) => (e.ruleVersion = "0.0.0"),
  (e) => (e.engine.provenance = "observed"),
  (e) => (e.engine.version = "latest"),
  (e) => e.limitations.push("SECRET_CANARY"),
  (e) => e.summary.findings++,
  (e) => e.summary.severity.critical++,
  (e) => e.summary.duplicateOrdinals++,
  (e) => (e.sources[0].sourceId = 2),
  (e) => (e.sources[0].sha256 = "bad"),
  (e) => (e.sources[0].bytes = -1),
  (e) => (e.sources[0].statementCount = 0),
  (e) => (e.sources[0].status = "malformed"),
  (e) => (e.sources[0].staticFindings[0].rationale = "SECRET_CANARY"),
  (e) => (e.sources[0].staticFindings[0].span.end = 999),
  (e) => (e.sources[0].staticFindings[0].line = 0),
  (e) =>
    e.sources[0].staticFindings.push({ ...e.sources[0].staticFindings[0] }),
  (e) => (e.sources[0].staticFindings[0].rawSql = "SECRET_CANARY"),
];
for (const [i, change] of mutations.entries())
  test("invalid evidence mutation " + i + " rejected", () => {
    const e = structuredClone(makeEvidence());
    change(e);
    assert.throws(() => importOfflineEvidence(e));
  });
test("out-of-order source ordinals rejected", () => {
  const e = makeEvidence([
    { ordinal: 1, sql: "DROP TABLE t;" },
    { ordinal: 2, sql: "DROP TABLE u;" },
  ]);
  e.sources[1].ordinal = 0;
  assert.throws(() => importOfflineEvidence(e));
});
