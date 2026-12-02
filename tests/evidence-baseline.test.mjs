import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import { staticRisks } from "../dist/packages/core/src/risk-rules.js";
import { buildOfflineEvidence } from "../dist/packages/core/src/offline-evidence.js";
import { compareOfflineEvidence } from "../dist/packages/core/src/evidence-baseline.js";
function make(entries, version = "16") {
  const migrations = entries.map(([ordinal, sql]) => {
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
        .filter((e, i) => i && e[0] === entries[i - 1][0])
        .map((e) => e[0]),
    ),
  ];
  const gaps = entries.flatMap((e, i) =>
    i && e[0] > entries[i - 1][0] + 1
      ? [{ after: entries[i - 1][0], before: e[0] }]
      : [],
  );
  return buildOfflineEvidence({
    engine: { version },
    migrations,
    duplicates,
    gaps,
  });
}
test("same source findings remain static and external unverified", () => {
  const a = make([[1, "DROP TABLE t;"]]),
    r = compareOfflineEvidence(a, a);
  assert.equal(r.counts.unchanged, 1);
  assert.equal(r.counts.existingFindings, 1);
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.equal(r.provenance, "external-unverified");
});
test("changed, removed and new sources are not runtime regressions or resolutions", () => {
  const a = make([
    [1, "DROP TABLE t;"],
    [2, "DROP TABLE u;"],
    [3, "DROP TABLE v;"],
  ]);
  const b = make([
    [1, "DROP TABLE t;"],
    [2, "CREATE TABLE u (id int);"],
    [4, "TRUNCATE w;"],
  ]);
  const r = compareOfflineEvidence(a, b);
  assert.deepEqual(
    r.sources.map((s) => s.status),
    ["unchanged", "modified", "removed", "added"],
  );
  assert.equal(r.counts.newFindings, 2);
  assert.equal(r.counts.unknownFindings, 2);
  assert.equal(r.executable, false);
});
test("duplicate ordinals prevent identity matching", () => {
  const a = make([
      [1, "DROP TABLE t;"],
      [1, "DROP TABLE u;"],
    ]),
    r = compareOfflineEvidence(a, a);
  assert.equal(r.counts.ambiguous, 1);
  assert.equal(r.counts.existingFindings, 0);
  assert.equal(r.counts.unknownFindings, 4);
});
test("same hash with different valid findings is conflicting not resolved", () => {
  const a = make([[1, "DROP TABLE t;"]]),
    b = structuredClone(a);
  b.sources[0].staticFindings = [];
  b.summary.findings = 0;
  b.summary.severity.critical = 0;
  const r = compareOfflineEvidence(a, b);
  assert.equal(r.counts.conflicting, 1);
  assert.equal(r.counts.unknownFindings, 1);
});
test("version mismatch blocks source comparisons", () => {
  const a = make([[1, "DROP TABLE t;"]], "16"),
    b = make([[1, "DROP TABLE t;"]], "17");
  const r = compareOfflineEvidence(a, b);
  assert.equal(r.comparable, false);
  assert.deepEqual(r.sources, []);
  assert.equal(r.counts.unknownFindings, 2);
});
