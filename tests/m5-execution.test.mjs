import test from "node:test";
import assert from "node:assert/strict";
import { classifyM5Execution } from "../dist/packages/core/src/m5-execution.js";
import { parseRuntimeCheckpoint } from "../dist/packages/core/src/runtime-journal.js";
const base = {
  outcome: "PASS",
  terminal: true,
  assertionsComplete: true,
  cancelled: false,
  cleaned: true,
};
test("explicit native cancellation remains distinct from timeout, failure, and missing evidence", () => {
  assert.deepEqual(classifyM5Execution(base), {
    executionStatus: "COMPLETED",
    outcome: "PASS",
  });
  assert.deepEqual(
    classifyM5Execution({ ...base, cancelled: true, outcome: "BLOCKED" }),
    { executionStatus: "CANCELLED", outcome: "CANCELLED" },
  );
  assert.deepEqual(classifyM5Execution({ ...base, terminal: false }), {
    executionStatus: "PARTIAL",
    outcome: "INCONCLUSIVE",
  });
  assert.deepEqual(classifyM5Execution({ ...base, outcome: "FAIL" }), {
    executionStatus: "COMPLETED",
    outcome: "FAIL",
  });
  assert.deepEqual(classifyM5Execution({ ...base, outcome: "NOT_RUN" }), {
    executionStatus: "NOT_RUN",
    outcome: "NOT_RUN",
  });
  assert.throws(
    () => classifyM5Execution({ ...base, outcome: "CANCELLED" }),
    /UNBOUND/,
  );
});
test("native runtime journal only accepts cancellation on non-success terminal record", () => {
  const h = "a".repeat(64),
    c = {
      phase: "terminal",
      at: "2026-12-04T10:00:00.000Z",
      configSha256: h,
      planSha256: h,
      executionSha256: h,
      targetSha256: h,
      result: "BLOCKED",
      cleanup: "CLEANED",
    };
  assert.equal(
    parseRuntimeCheckpoint({ ...c, cancelled: true }).cancelled,
    true,
  );
  assert.equal(parseRuntimeCheckpoint(c).cancelled, undefined);
  assert.throws(() =>
    parseRuntimeCheckpoint({ ...c, result: "PASS", cancelled: true }),
  );
  assert.throws(() =>
    parseRuntimeCheckpoint({
      ...c,
      phase: "setup",
      result: null,
      cleanup: null,
      cancelled: true,
    }),
  );
});
