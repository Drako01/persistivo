import assert from "node:assert/strict";
import { test } from "node:test";
import { qualifyRuntime } from "../dist/packages/adapters/src/runtime-qualification.js";
import { probeRuntime } from "../dist/packages/adapters/src/runtime-preflight.js";
import { config, digest, id, mockDocker } from "./runtime-test-fixtures.mjs";
const execute = async (options = {}) => {
  const m = mockDocker(options);
  const report = await qualifyRuntime(
    m.run,
    config,
    digest,
    m.approve,
    m.guard,
  );
  return { ...m, report };
};
const called = (m, cmd) => m.calls.some((a) => a[1] === cmd);
const sql = (m) => m.calls.filter((a) => a[3] === "psql");
test("read-only preflight never mutates Docker", async () => {
  const m = mockDocker();
  assert.equal((await probeRuntime(m.run, config)).ready, true);
  assert.deepEqual(
    m.calls.map((a) => a[0]),
    ["info", "image"],
  );
});
test("two-stage approval gates fixed fixture, rechecks ownership and cleans exact ID", async () => {
  const m = await execute();
  assert.equal(m.report.result, "PASS");
  assert.equal(m.report.cleanup, "CLEANED");
  assert.equal(m.report.checks.length, 16);
  assert.deepEqual(
    m.reviews.map((r) => r.phase),
    ["provision", "execute"],
  );
  assert.notEqual(m.reviews[0].digest, m.reviews[1].digest);
  assert.equal(m.reviews[1].details.targetId, id);
  assert.equal(m.report.userMigrationsExecuted, false);
  assert.equal(m.report.release, "INCONCLUSIVE");
  assert.equal(sql(m).length, 11);
  assert.deepEqual(
    m.calls.find((a) => a[1] === "rm"),
    ["container", "rm", "-f", id],
  );
  assert.ok(m.calls.filter((a) => a[1] === "inspect").length >= 9);
  assert.doesNotMatch(
    JSON.stringify(m.report),
    new RegExp(id + "|CANARY|CREATE TABLE|local-daemon"),
  );
});
test("provision rejection or invalid image never creates a container", async () => {
  for (const options of [
    { deny: "provision" },
    { badImage: true },
    { stale: true },
  ]) {
    const m = await execute(options);
    assert.equal(m.report.result, "BLOCKED");
    assert.equal(called(m, "create"), false);
    assert.equal(m.report.cleanup, "NOT_REQUIRED");
  }
});
test("second rejection cleans stopped target without starting or executing", async () => {
  const m = await execute({ deny: "execute" });
  assert.equal(m.report.result, "BLOCKED");
  assert.equal(m.report.cleanup, "CLEANED");
  assert.equal(called(m, "start"), false);
  assert.equal(sql(m).length, 0);
});
test("uncertain creation never deletes by name or guesses a target", async () => {
  const m = await execute({ createError: true });
  assert.equal(m.report.cleanup, "UNKNOWN");
  assert.equal(called(m, "rm"), false);
});
test("target substitution prevents both start and cleanup", async () => {
  const m = await execute({ wrongOwner: true });
  assert.equal(m.report.cleanup, "UNKNOWN");
  assert.equal(called(m, "start"), false);
  assert.equal(called(m, "rm"), false);
});
test("unsafe mount blocks start, removes only verified container and keeps residue unknown", async () => {
  const m = await execute({ unsafeMount: true });
  assert.equal(m.report.cleanup, "UNKNOWN");
  assert.equal(called(m, "start"), false);
  assert.equal(called(m, "rm"), true);
});
test("real isolation or resource observation failure prevents SQL", async () => {
  for (const options of [{ badNetwork: true }, { badBudget: true }]) {
    const m = await execute(options);
    assert.notEqual(m.report.result, "PASS");
    assert.equal(sql(m).length, 0);
    assert.equal(m.report.cleanup, "CLEANED");
  }
});
test("fixture mismatch fails, unknown SQL execution is inconclusive, no retries", async () => {
  for (const [options, result] of [
    [{ badSql: true }, "FAIL"],
    [{ sqlError: true }, "INCONCLUSIVE"],
  ]) {
    const m = await execute(options);
    assert.equal(m.report.result, result);
    assert.equal(sql(m).length, 3);
    assert.equal(m.report.cleanup, "CLEANED");
    assert.doesNotMatch(JSON.stringify(m.report), /CANARY/);
  }
});
test("cleanup unknown prevents qualified PASS and does not remove volumes", async () => {
  for (const options of [{ cleanupError: true }, { residual: true }]) {
    const m = await execute(options);
    assert.equal(m.report.result, "BLOCKED");
    assert.equal(m.report.cleanup, "UNKNOWN");
    assert.ok(!m.calls.some((a) => a.includes("-v") && a[1] === "rm"));
  }
});
test("daemon identity change blocks mutation", async () => {
  const m = await execute({ daemonChangeAt: 2 });
  assert.equal(m.report.result, "BLOCKED");
  assert.equal(called(m, "create"), false);
});
test("changed config or expiry after review prevents create", async () => {
  const m = mockDocker();
  let current = true;
  const r = await qualifyRuntime(
    m.run,
    config,
    digest,
    async () => {
      current = false;
      return true;
    },
    { current: async () => current, cancelled: () => false },
  );
  assert.equal(r.result, "BLOCKED");
  assert.equal(called(m, "create"), false);
  const n = mockDocker();
  let now = 100;
  const expired = await qualifyRuntime(
    n.run,
    config,
    digest,
    async () => {
      now += 121000;
      return true;
    },
    n.guard,
    () => now,
  );
  assert.equal(expired.result, "BLOCKED");
  assert.equal(called(n, "create"), false);
});
