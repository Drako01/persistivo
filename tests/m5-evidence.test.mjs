import test from "node:test";
import assert from "node:assert/strict";
import {
  sealM5Report,
  importM5Report,
  compareM5Reports,
  evaluateM5Gate,
  formatM5Report,
} from "../dist/packages/core/src/m5-evidence.js";
const h = (c) => c.repeat(64);
const make = (options = {}) => {
  const base = {
    schemaVersion: 2,
    kind: "persistivo-run-evidence",
    runId: "a".repeat(32),
    projectSha256: h("a"),
    engine: "sqlite",
    version: "3.49.1",
    configSha256: h("b"),
    sourceSha256: h("c"),
    fixtureSha256: h("d"),
    planSha256: h("e"),
    scopeSha256: h("f"),
    policySha256: h("0"),
    adapterVersion: "m5-v1",
    targetKind: "owned-disposable",
    startedAt: "2026-12-04T10:00:00.000Z",
    finishedAt: "2026-12-04T10:01:00.000Z",
    journalSha256: h("1"),
    executionStatus: "COMPLETED",
    outcome: "PASS",
    cleanup: "CLEANED",
    recovery: "VERIFIED",
    assertions: [
      {
        identitySha256: h("2"),
        semanticSha256: h("3"),
        sourceSha256: h("c"),
        expected: 1,
        actual: 1,
        verdict: "PASS",
      },
    ],
    findings: [],
    observations: [],
    omissions: [],
  };
  return { ...base, ...options };
};
test("canonical sealed report, import never authenticates", () => {
  const a = sealM5Report(make()),
    b = sealM5Report({ ...make(), assertions: [...make().assertions] });
  assert.equal(a.sha256, b.sha256);
  assert.equal(importM5Report(a).provenance, "external-unverified");
  assert.throws(() => importM5Report({ ...a, sha256: h("0") }), /DIGEST/);
  assert.throws(() => sealM5Report({ ...make(), secret: "CANARY" }));
  assert.throws(() => sealM5Report(make({ configSha256: null })), /OMISSION/);
  assert.throws(
    () => sealM5Report(make({ startedAt: "2026-02-30T10:00:00.000Z" })),
    /TIME/,
  );
});
test("false pass, malformed verdict and duplicates rejected", () => {
  const a = make().assertions[0];
  assert.throws(
    () => sealM5Report(make({ assertions: [{ ...a, actual: 0 }] })),
    /CONTRADICTION/,
  );
  assert.throws(() => sealM5Report(make({ assertions: [a, a] })), /DUPLICATE/);
  assert.throws(() => sealM5Report(make({ cleanup: "UNKNOWN" })), /FALSE_PASS/);
  assert.throws(
    () => sealM5Report(make({ assertions: [{ ...a, actual: null }] })),
    /MISSING/,
  );
});
test("explicit digest, regressions and preexisting failures", () => {
  const a = sealM5Report(make());
  const failure = { ...make().assertions[0], actual: 0, verdict: "FAIL" };
  const b = sealM5Report(make({ outcome: "FAIL", assertions: [failure] }));
  assert.equal(compareM5Reports(a, b, a.sha256).rows[0].change, "introduced");
  assert.equal(compareM5Reports(b, b, b.sha256).rows[0].change, "existing");
  assert.equal(compareM5Reports(b, a, b.sha256).rows[0].change, "resolved");
  assert.equal(compareM5Reports(a, a, a.sha256).rows[0].change, "stable");
  assert.throws(() => compareM5Reports(a, b, b.sha256), /BASELINE/);
  const c = sealM5Report(make({ scopeSha256: h("7") }));
  assert.equal(compareM5Reports(a, c, a.sha256).comparable, false);
  assert.equal(compareM5Reports(a, c, a.sha256).rows[0].change, "unknown");
  const d = sealM5Report(
    make({ assertions: [{ ...make().assertions[0], expected: 2, actual: 2 }] }),
  );
  assert.equal(
    compareM5Reports(a, d, a.sha256).rows[0].change,
    "changed-expectation",
  );
});
test("gate cannot turn an imported claim into authorization", () => {
  const a = sealM5Report(make());
  const b = sealM5Report(
    make({
      outcome: "FAIL",
      assertions: [{ ...make().assertions[0], actual: 0, verdict: "FAIL" }],
    }),
  );
  assert.equal(evaluateM5Gate(a, "strict").verdict, "BLOCKED");
  assert.equal(evaluateM5Gate(b, "strict").verdict, "FAIL");
  assert.equal(
    evaluateM5Gate(b, "regression-only", b, b.sha256).verdict,
    "BLOCKED",
  );
  assert.equal(
    evaluateM5Gate(b, "regression-only", a, a.sha256).verdict,
    "FAIL",
  );
  assert.ok(
    evaluateM5Gate(a, "regression-only").reasons.includes("BASELINE_REQUIRED"),
  );
  assert.equal(evaluateM5Gate(a, "strict").publicationAuthorized, false);
  const partial = sealM5Report(
    make({
      executionStatus: "PARTIAL",
      outcome: "INCONCLUSIVE",
      omissions: ["PARTIAL_RUN"],
    }),
  );
  assert.ok(
    evaluateM5Gate(partial, "strict").reasons.includes(
      "REQUIRED_EVIDENCE_MISSING",
    ),
  );
});
test("report JUnit never creates green release", () => {
  const a = sealM5Report(make());
  assert.match(formatM5Report(a, "junit"), /errors="1"/);
  assert.match(formatM5Report(a, "junit"), /skipped="1"/);
  assert.deepEqual(JSON.parse(formatM5Report(a, "json")), a);
  assert.match(formatM5Report(a, "markdown"), /INCONCLUSIVE/);
});

test("observations and static findings reject arbitrary payloads", () => {
  const a = make({
    observations: [
      {
        kind: "OBSERVED",
        identitySha256: h("4"),
        metric: "elapsed-ms",
        value: 42,
      },
    ],
  });
  assert.equal(sealM5Report(a).report.observations[0].value, 42);
  assert.throws(() =>
    sealM5Report({
      ...a,
      observations: [{ ...a.observations[0], value: "SECRET" }],
    }),
  );
  assert.throws(() =>
    sealM5Report({
      ...a,
      findings: [
        {
          kind: "STATIC_RISK",
          sourceSha256: h("c"),
          identitySha256: h("5"),
          id: "DDL-001",
          severity: "critical",
          rationale: "SECRET",
          ruleVersion: "1.4.0",
          line: 1,
          column: 1,
        },
      ],
    }),
  );
});

test("summary is canonical and contradictory imported counts fail closed", () => {
  const a = sealM5Report(make());
  assert.equal(a.report.summary.assertions, 1);
  assert.equal(a.report.summary.verdicts.PASS, 1);
  assert.equal(a.report.summary.verdicts.FAIL, 0);
  assert.throws(
    () =>
      sealM5Report({
        ...a.report,
        summary: { ...a.report.summary, assertions: 2 },
      }),
    /SUMMARY_CONTRADICTION/,
  );
  assert.throws(
    () =>
      sealM5Report({
        ...a.report,
        summary: {
          ...a.report.summary,
          verdicts: { ...a.report.summary.verdicts, PASS: 0 },
        },
      }),
    /SUMMARY_CONTRADICTION/,
  );
  const { summary, ...without } = a.report;
  assert.throws(
    () => importM5Report({ report: without, sha256: a.sha256 }),
    /SUMMARY_REQUIRED/,
  );
});
test("object observations compare stable, changed, missing and incomplete", () => {
  const object = (identity, value) => ({
    kind: "OBSERVED",
    identitySha256: h(identity),
    metric: "schema-digest",
    value: h(value),
  });
  const a = sealM5Report(
    make({
      observations: [object("4", "a"), object("5", "b"), object("6", "c")],
    }),
  );
  const b = sealM5Report(
    make({
      observations: [object("4", "a"), object("5", "d"), object("7", "c")],
    }),
  );
  const result = compareM5Reports(a, b, a.sha256);
  assert.deepEqual(
    result.observationChanges.map((x) => x.change),
    ["stable", "changed", "removed", "added"],
  );
  const partial = sealM5Report(
    make({
      observations: [object("4", "a")],
      omissions: ["OBSERVATIONS_OMITTED"],
    }),
  );
  assert.ok(
    compareM5Reports(a, partial, a.sha256).observationChanges.every(
      (x) => x.change === "unknown",
    ),
  );
});

test("fixed canonical v2 golden digests for all four engines", () => {
  const goldens = [
    [
      "postgresql",
      "16.16",
      "4f5e53fc7103d02c418fdec14258fe87a265ae4addeb77da57b33ec6e3f11d7f",
    ],
    [
      "mysql",
      "8.4.4",
      "6c4fceb825c5eaae26cff3117751a62ff81cde1b6ec5925135677045078add3f",
    ],
    [
      "mariadb",
      "11.4.5",
      "273ff4a4ddb944efd64b61d832fa83e7a151c8d64832fd75611702152cfa1dde",
    ],
    [
      "sqlite",
      "3.49.1",
      "a9b6c5e203e9b303434023181ef88643691347fc1014a0c3818d85aea9f9d16c",
    ],
  ];
  for (const [engine, version, digest] of goldens) {
    const sealed = sealM5Report(make({ engine, version }));
    assert.equal(sealed.sha256, digest);
    assert.equal(
      importM5Report(JSON.parse(formatM5Report(sealed, "json"))).sha256,
      digest,
    );
  }
});
test("interrupted run does not invent a finish time", () => {
  const e = sealM5Report(
    make({
      finishedAt: null,
      executionStatus: "PARTIAL",
      outcome: "INCONCLUSIVE",
      omissions: ["TIME_UNKNOWN", "PARTIAL_RUN"],
    }),
  );
  assert.equal(e.report.finishedAt, null);
  assert.equal(e.report.startedAt, "2026-12-04T10:00:00.000Z");
  assert.throws(() => sealM5Report(make({ startedAt: null })), /TIME/);
  assert.throws(() => sealM5Report(make({ finishedAt: null })), /OMISSION/);
});
