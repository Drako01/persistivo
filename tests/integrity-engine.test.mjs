import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { parseIntegrityCase } from "../dist/packages/core/src/integrity-contract.js";
import { evaluateSyntheticIntegrity } from "../dist/packages/core/src/integrity-evaluator.js";
import { simulateIntegrityCase } from "../dist/packages/core/src/integrity-simulation.js";
const good = JSON.parse(
  await readFile(
    new URL("../fixtures/integrity-good.json", import.meta.url),
    "utf8",
  ),
);
const bad = JSON.parse(
  await readFile(
    new URL("../fixtures/integrity-regressed.json", import.meta.url),
    "utf8",
  ),
);
const result = (input, id) =>
  evaluateSyntheticIntegrity(input).checks.find((c) => c.id === id);
test("all good synthetic assertions pass but database verdict remains inconclusive", () => {
  const r = evaluateSyntheticIntegrity(good);
  assert.equal(r.counts.pass, 16);
  assert.equal(r.counts.fail, 0);
  assert.equal(r.simulationResult, "PASS");
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.equal(r.executionStatus, "NOT_RUN");
  assert.equal(r.executable, false);
});
test("regression fixture detects equal count but replaced row identity", () => {
  const r = evaluateSyntheticIntegrity(bad);
  assert.equal(r.simulationResult, "FAIL");
  assert.equal(r.checks.find((c) => c.id === "A001").result, "PASS");
  assert.equal(r.checks.find((c) => c.id === "A003").result, "FAIL");
  assert.equal(r.checks.find((c) => c.id === "A007").observed, 1);
  for (const id of [
    "A002",
    "A004",
    "A005",
    "A008",
    "A009",
    "A010",
    "A011",
    "A015",
  ])
    assert.equal(r.checks.find((c) => c.id === id).result, "FAIL", id);
  assert.equal(r.checks.find((c) => c.id === "A013").result, "INCONCLUSIVE");
});
test("input immutable and repeated simulation deterministic", () => {
  const before = JSON.stringify(good);
  assert.deepEqual(
    evaluateSyntheticIntegrity(good),
    evaluateSyntheticIntegrity(good),
  );
  assert.equal(JSON.stringify(good), before);
  const s = simulateIntegrityCase(good);
  assert.notEqual(s.before.orders[0], s.after.orders[0]);
  assert.equal(s.before.orders[0].reference, null);
  assert.notEqual(s.after.orders[0].reference, null);
});
test("ambiguous or absent mutation target halts all checks", () => {
  const scenario = {
    ...good,
    mutations: [
      { kind: "drop-order", id: 1 },
      { kind: "alter-amount", id: 1 },
    ],
  };
  const r = evaluateSyntheticIntegrity(scenario);
  assert.equal(r.appliedMutations, 1);
  assert.equal(r.simulationComplete, false);
  assert.equal(r.counts.inconclusive, 16);
  assert.equal(r.counts.pass, 0);
  const duplicate = {
    ...good,
    mutations: [
      { kind: "duplicate-order", id: 1 },
      { kind: "mark-paid", id: 1 },
    ],
  };
  assert.equal(evaluateSyntheticIntegrity(duplicate).counts.inconclusive, 16);
});
test("selected value comparison detects a lost or changed record", () => {
  const scenario = { ...good, mutations: [{ kind: "alter-amount", id: 1 }] };
  assert.equal(result(scenario, "A013").observed, 1);
  const lost = { ...good, mutations: [{ kind: "drop-order", id: 1 }] };
  assert.equal(result(lost, "A013").observed, 1);
});
test("sum min max handle empty order dataset without substituting null for zero", () => {
  const scenario = {
    ...good,
    fixture: { ...good.fixture, rows: 8 },
    mutations: Array.from({ length: 8 }, (_, i) => ({
      kind: "drop-order",
      id: i + 1,
    })),
  };
  const r = evaluateSyntheticIntegrity(scenario);
  assert.equal(r.checks.find((c) => c.id === "A010").observed, 0);
  for (const id of ["A011", "A012"])
    assert.equal(r.checks.find((c) => c.id === id).reason, "EMPTY_AGGREGATE");
});
test("status transitions require comparable row identities", () => {
  assert.equal(result(good, "A016").observed, 1);
  assert.equal(
    result({ ...good, mutations: [{ kind: "drop-order", id: 1 }] }, "A016")
      .result,
    "INCONCLUSIVE",
  );
});
test("report does not contain fixture rows, mutation ids, SQL, references or raw column values", () => {
  const output = JSON.stringify(evaluateSyntheticIntegrity(good));
  assert.doesNotMatch(
    output,
    /synthetic-backfill|customerId|amountCents|"orders"|"customers"|"seed"|"mutations":\[/,
  );
});
const invalid = [
  (x) => (x.schemaVersion = 2),
  (x) => (x.kind = "live"),
  (x) => (x.fixture.kind = "production"),
  (x) => (x.fixture.rows = 10001),
  (x) => (x.fixture.seed = -1),
  (x) => (x.sql = "SECRET_CANARY"),
  (x) => (x.mutations[0].kind = "execute"),
  (x) => (x.mutations[0].id = 1),
  (x) => (x.mutations[1].id = 0),
  (x) => (x.mutations[1].id = 33),
  (x) => (x.mutations[1].value = "SECRET_CANARY"),
  (x) => (x.mutations = Array(101).fill(x.mutations[0])),
  (x) => (x.assertions = []),
  (x) => (x.assertions[0].id = "secret"),
  (x) => (x.assertions[1].id = x.assertions[0].id),
  (x) => (x.assertions[0].table = "production"),
  (x) => (x.assertions[0].kind = "arbitrary-sql"),
  (x) => (x.assertions[0].query = "SELECT *"),
  (x) => (x.assertions[4].equals = -1),
  (x) => (x.assertions[8].min = 2000000),
  (x) => (x.assertions[9].aggregate = "avg"),
  (x) => (x.assertions[12].column = "password"),
  (x) => (x.assertions[15].to = "unknown"),
  (x) => (x.assertions = Array(101).fill(x.assertions[0])),
  (x) => (x.mutations[1] = { kind: "drop-customer", id: 9 }),
];
for (const [i, mutate] of invalid.entries())
  test("invalid integrity contract " + i, () => {
    const x = structuredClone(good);
    mutate(x);
    assert.throws(() => parseIntegrityCase(x));
  });
