import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { evaluateSyntheticRecovery } from "../dist/packages/core/src/recovery-engine.js";
import { parseRecoveryCase } from "../dist/packages/core/src/recovery-contract.js";
import { compareRecoveryStates } from "../dist/packages/core/src/recovery-comparison.js";
import { generateSyntheticFixture } from "../dist/packages/core/src/synthetic-fixture.js";
const load = async (name) =>
  JSON.parse(
    await readFile(
      new URL("../fixtures/recovery-" + name + ".json", import.meta.url),
      "utf8",
    ),
  );
for (const [name, expected] of [
  ["down", "PASS"],
  ["down-loss", "FAIL"],
  ["transaction", "PASS"],
  ["restore", "PASS"],
  ["forward", "PASS"],
  ["expand", "PASS"],
  ["interrupted", "INCONCLUSIVE"],
]) {
  test(
    name + " synthetic recovery is deterministic and cannot qualify release",
    async () => {
      const input = await load(name),
        r = evaluateSyntheticRecovery(input);
      assert.equal(r.simulationResult, expected);
      assert.deepEqual(r, evaluateSyntheticRecovery(input));
      assert.equal(r.verdict, "INCONCLUSIVE");
      assert.equal(r.executionStatus, "NOT_RUN");
      assert.equal(r.executable, false);
      assert.equal(r.cleanupAuthorized, false);
      assert.doesNotMatch(
        JSON.stringify(r),
        /synthetic-backfill-|customerId|reference":/,
      );
    },
  );
}
test("transaction rollback distinguishes partial work from exact recovery", async () => {
  const r = evaluateSyntheticRecovery(await load("transaction"));
  assert.equal(r.appliedMutations, 1);
  assert.equal(r.migrationComparison.result, "FAIL");
  assert.equal(r.comparison.result, "PASS");
  assert.equal(r.separateRestoreTarget, false);
});
test("restore is a distinct in-memory copy; forward recovery can differ from baseline", async () => {
  const restored = evaluateSyntheticRecovery(await load("restore"));
  assert.equal(restored.separateRestoreTarget, true);
  assert.equal(restored.comparison.result, "PASS");
  assert.ok(restored.snapshots.afterMigration.orphans > 0);
  const forward = evaluateSyntheticRecovery(await load("forward"));
  assert.equal(forward.comparison.result, "FAIL");
  assert.equal(forward.snapshots.afterRecovery.remainingReferences, 0);
});
test("partial or unknown operations never silently run recovery", async () => {
  const r = evaluateSyntheticRecovery(await load("interrupted"));
  assert.equal(r.recoveryStatus, "BLOCKED");
  assert.equal(r.recoveredMutations, 0);
  assert.ok(r.checks.every((c) => c.result === "INCONCLUSIVE"));
  const input = await load("down");
  input.migration = [
    { kind: "drop-order", id: 1 },
    { kind: "mark-paid", id: 1 },
  ];
  assert.equal(evaluateSyntheticRecovery(input).recoveryStatus, "BLOCKED");
  const failed = await load("down");
  failed.recovery.mutations = [
    { kind: "drop-order", id: 1 },
    { kind: "mark-paid", id: 1 },
  ];
  assert.equal(evaluateSyntheticRecovery(failed).recoveryStatus, "FAILED");
});
test("expand contract requires both projections and explicit modeled retirement", async () => {
  const input = await load("expand");
  input.recovery.retireLegacy = false;
  assert.equal(
    evaluateSyntheticRecovery(input).compatibility.contractAllowed,
    false,
  );
  assert.equal(
    evaluateSyntheticRecovery(input).simulationResult,
    "INCONCLUSIVE",
  );
  input.recovery.retireLegacy = true;
  input.recovery.mutations = [{ kind: "mark-paid", id: 1 }];
  assert.equal(
    evaluateSyntheticRecovery(input).compatibility.legacyCompatible,
    false,
  );
  assert.equal(evaluateSyntheticRecovery(input).simulationResult, "FAIL");
});
test("exact comparison is order independent but never equates duplicate identities", async () => {
  const { fixture } = await load("down");
  const d = generateSyntheticFixture(fixture);
  assert.equal(
    compareRecoveryStates(d, {
      customers: [...d.customers].reverse(),
      orders: [...d.orders].reverse(),
    }).result,
    "PASS",
  );
  assert.equal(
    compareRecoveryStates(d, {
      customers: d.customers,
      orders: [...d.orders, d.orders[0]],
    }).result,
    "INCONCLUSIVE",
  );
});
test("strict recovery rejects unsafe or impossible contracts", async () => {
  for (const change of [
    (x) => (x.extra = "secret"),
    (x) => (x.recovery.mutations = []),
    (x) => (x.failure = { kind: "partial-commit", after: 0 }),
    (x) => (x.recovery.mode = "transactional-rollback"),
    (x) => (x.recovery.retireLegacy = true),
    (x) => (x.migration = [{ kind: "SQL", id: 1 }]),
    (x) =>
      (x.migration = Array.from({ length: 100 }, () => ({
        kind: "mark-paid",
        id: 1,
      }))),
    (x) => (x.fixture.rows = 10001),
    (x) => x.assertions.push(x.assertions[0]),
  ]) {
    const input = await load("down");
    change(input);
    assert.throws(() => parseRecoveryCase(input));
  }
});

test("fixed preservation guards cannot be waived by omitting identity checks", async () => {
  const input = await load("down-loss");
  input.recovery.mode = "forward-recovery";
  input.assertions = [
    { id: "A001", kind: "foreign-key-violations", equals: 0 },
  ];
  const r = evaluateSyntheticRecovery(input);
  assert.equal(r.counts.pass, 1);
  assert.equal(r.preservation, "FAIL");
  assert.equal(r.simulationResult, "FAIL");
});
test("duplicates cannot masquerade as a successful forward recovery", async () => {
  const input = await load("forward");
  input.failure = { kind: "none", after: null };
  input.migration = [{ kind: "duplicate-order", id: 1 }];
  input.assertions = [
    { id: "A001", kind: "foreign-key-violations", equals: 0 },
  ];
  const r = evaluateSyntheticRecovery(input);
  assert.equal(r.preservation, "INCONCLUSIVE");
  assert.equal(r.simulationResult, "INCONCLUSIVE");
});
