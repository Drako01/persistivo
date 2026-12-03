import assert from "node:assert/strict";
import test from "node:test";
import { waitForServerSource } from "../tools/relational/server-source-readiness.mjs";

function clock() {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
    timeoutMs: 2000,
    intervalMs: 100,
  };
}

test("TLS fixture ignores the bootstrap server and temporary socket outage", async () => {
  const replies = ["1\t0", "1\t3307", null, "0\t3307"];
  let calls = 0;
  await waitForServerSource(
    async (timeout) => {
      assert.ok(timeout > 0 && timeout <= 3000);
      const reply = replies[calls++];
      if (reply === null) throw Error("socket temporarily absent");
      return reply;
    },
    3307,
    clock(),
  );
  assert.equal(calls, 4);
});

test("wrong port and socket-only server never qualify", async () => {
  for (const raw of ["0\t3306", "1\t3307", "1", ""]) {
    await assert.rejects(
      waitForServerSource(async () => raw, 3307, clock()),
      /TLS_FIXTURE_NOT_READY: NOT_FINAL_SERVER/,
    );
  }
});

test("unavailable server times out without leaking probe errors", async () => {
  await assert.rejects(
    waitForServerSource(
      async () => {
        throw Error("synthetic private credential");
      },
      3307,
      clock(),
    ),
    (error) => error.message === "TLS_FIXTURE_NOT_READY: PROBE_FAILED",
  );
});

test("invalid port is rejected before probing", async () => {
  await assert.rejects(
    waitForServerSource(async () => assert.fail("unexpected probe"), 0),
    /TLS_FIXTURE_INVALID_PORT/,
  );
});
