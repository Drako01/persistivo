import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  runIndependentM9,
  verifyTransfer,
} from "../dist/packages/adapters/src/m9-independent.js";

const d = (c) => c.repeat(64);
const capture = () => ({
  archive: {
    bytes: Buffer.from("synthetic"),
    sha256: createHash("sha256").update("synthetic").digest("hex"),
  },
  binding: { sourceSha256: d("b"), planSha256: d("c"), targetSha256: d("d") },
});
const report = (runId, overrides = {}) => ({
  runId,
  result: "PASS",
  cleanup: "CLEANED",
  journalPersisted: true,
  sourceSha256: d("b"),
  planSha256: d("c"),
  independentRestore: false,
  ...overrides,
});

test("independent transfer requires cleaned origin and distinct destination; wipes archive", async () => {
  const captured = capture(),
    phases = [];
  const result = await runIndependentM9(async (mode) => {
    phases.push(mode.kind);
    if (mode.kind === "origin") {
      mode.capture(captured);
      return report("origin");
    }
    verifyTransfer(mode, d("b"), d("c"));
    assert.equal(mode.captured.archive.bytes.toString(), "synthetic");
    return report("destination");
  });
  assert.deepEqual(phases, ["origin", "destination"]);
  assert.equal(result.independentRestore, true);
  assert.equal(result.restoreRunId, "destination");
  assert.ok(captured.archive.bytes.every((n) => n === 0));
});

test("uncertain origin never provisions another target", async () => {
  const captured = capture();
  const result = await runIndependentM9(async (mode) => {
    assert.equal(mode.kind, "origin");
    mode.capture(captured);
    return report("origin", { cleanup: "UNKNOWN" });
  });
  assert.equal(result.result, "INCONCLUSIVE");
  assert.equal(result.independentRestore, false);
  assert.ok(captured.archive.bytes.every((n) => n === 0));
});

test("origin exception after capture clears bytes", async () => {
  const captured = capture();
  await assert.rejects(
    () =>
      runIndependentM9(async (mode) => {
        mode.capture(captured);
        throw Error("ORIGIN_FAILURE");
      }),
    /ORIGIN_FAILURE/,
  );
  assert.ok(captured.archive.bytes.every((n) => n === 0));
});

test("changed destination binding never grants pass", async () => {
  const captured = capture();
  const result = await runIndependentM9(async (mode) => {
    if (mode.kind === "origin") {
      mode.capture(captured);
      return report("origin");
    }
    assert.throws(
      () => verifyTransfer(mode, d("e"), d("c")),
      /M9_RESTORE_PLAN_CHANGED/,
    );
    return report("destination", { planSha256: d("e") });
  });
  assert.equal(result.result, "INCONCLUSIVE");
  assert.equal(result.independentRestore, false);
  assert.ok(captured.archive.bytes.every((n) => n === 0));
});

test("destination exception leaves cleanup unknown and clears native archive", async () => {
  const captured = capture();
  const result = await runIndependentM9(async (mode) => {
    if (mode.kind === "origin") {
      mode.capture(captured);
      return report("origin");
    }
    throw Error("DESTINATION_UNCERTAIN");
  });
  assert.equal(result.cleanup, "UNKNOWN");
  assert.equal(result.journalPersisted, false);
  assert.equal(result.result, "INCONCLUSIVE");
  assert.ok(captured.archive.bytes.every((n) => n === 0));
});

test("mismatched origin binding or archive bytes never provisions a destination", async () => {
  for (const corrupt of ["bytes", "source", "plan", "target"]) {
    const captured = capture();
    if (corrupt === "bytes") captured.archive.bytes[0] ^= 1;
    if (corrupt === "source") captured.binding.sourceSha256 = d("e");
    if (corrupt === "plan") captured.binding.planSha256 = d("f");
    if (corrupt === "target") captured.binding.targetSha256 = "invalid";
    const phases = [];
    const result = await runIndependentM9(async (mode) => {
      phases.push(mode.kind);
      if (mode.kind === "origin") {
        mode.capture(captured);
        return report("origin");
      }
      return report("destination");
    });
    assert.deepEqual(phases, ["origin"], corrupt);
    assert.equal(result.result, "INCONCLUSIVE");
    assert.equal(result.independentRestore, false);
    assert.ok(captured.archive.bytes.every((n) => n === 0));
  }
});

test("duplicate archive capture wipes both allocations on rejection", async () => {
  const first = capture(),
    second = capture();
  await assert.rejects(
    () =>
      runIndependentM9(async (mode) => {
        mode.capture(first);
        mode.capture(second);
        return report("origin");
      }),
    /M9_ARCHIVE_REPLAY/,
  );
  assert.ok(first.archive.bytes.every((n) => n === 0));
  assert.ok(second.archive.bytes.every((n) => n === 0));
});
