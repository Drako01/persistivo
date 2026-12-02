import test from "node:test";
import assert from "node:assert/strict";
import { cleanupSmoke } from "../tools/vscode/smoke-cleanup.mjs";

test("smoke cleanup removes only the created root after the child has exited", async () => {
  const calls = [],
    messages = [];
  assert.equal(
    await cleanupSmoke(
      "owned-root",
      true,
      "HOST_SMOKE",
      async (...args) => calls.push(args),
      (message) => messages.push(message),
    ),
    true,
  );
  assert.deepEqual(calls, [["owned-root", { recursive: true, force: true }]]);
  assert.deepEqual(messages, []);
  assert.equal(
    await cleanupSmoke(
      "owned-root",
      false,
      "HOST_SMOKE",
      async () => assert.fail("active child must preserve its files"),
      (message) => messages.push(message),
    ),
    false,
  );
  assert.deepEqual(messages, ["HOST_SMOKE_TEMP_RESIDUAL"]);
});

test("locked smoke files preserve the primary failure and expose only a bounded cleanup code", async () => {
  for (const code of [
    "EBUSY",
    "EPERM",
    "EACCES",
    "ENOTEMPTY",
    "SECRET_CANARY",
  ]) {
    const messages = [],
      primary = Error("VS_CODE_SMOKE_FAILED");
    let residual;
    await assert.rejects(
      async () => {
        try {
          throw primary;
        } finally {
          residual = !(await cleanupSmoke(
            "owned-root",
            true,
            "INSTALLED_SMOKE",
            async () => {
              throw Object.assign(Error("SECRET_CANARY"), { code });
            },
            (message) => messages.push(message),
          ));
        }
      },
      (error) => error === primary,
    );
    assert.equal(residual, true);
    assert.deepEqual(messages, [
      `INSTALLED_SMOKE_TEMP_RESIDUAL: ${code === "SECRET_CANARY" ? "UNKNOWN" : code}`,
    ]);
    assert.ok(!messages.join().includes("SECRET_CANARY"));
  }
});
