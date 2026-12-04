import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ownedApproval } from "../dist/packages/adapters/src/owned-approval.js";
import { withOwnedRun } from "../dist/packages/adapters/src/owned-run.js";

test("owned approval is ordered, run-bound and single-use", async () => {
  const seen = [];
  const approve = ownedApproval(
    "run-a",
    100,
    async (review) => {
      seen.push(review);
      return true;
    },
    async () => {},
    () => 1,
  );
  await assert.rejects(approve("execute", {}), /OWNED_APPROVAL_STALE/);
  const first = await approve("provision", { plan: "a" });
  const second = await approve("execute", { target: "b" });
  assert.notEqual(first, second);
  assert.equal(seen[1].details.provisionSha256, first);
  assert.equal(seen[1].details.runId, "run-a");
  assert.equal(seen[1].details.target, "b");
  await assert.rejects(approve("execute", {}), /OWNED_APPROVAL_STALE/);
});

test("approval tampering, expiry and denied phase cannot authorize execution", async () => {
  const tampered = ownedApproval(
    "run",
    10,
    async (r) => {
      r.details.plan = "changed";
      return true;
    },
    async () => {},
    () => 0,
  );
  await assert.rejects(
    tampered("provision", { plan: "original" }),
    /OWNED_APPROVAL_STALE/,
  );
  await assert.rejects(tampered("execute", {}), /OWNED_APPROVAL_STALE/);
  let now = 0;
  const expired = ownedApproval(
    "run",
    10,
    async () => {
      now = 10;
      return true;
    },
    async () => {},
    () => now,
  );
  await assert.rejects(expired("provision", {}), /OWNED_APPROVAL_STALE/);
  const denied = ownedApproval(
    "run",
    10,
    async () => false,
    async () => {},
    () => 0,
  );
  await assert.rejects(denied("provision", {}), /OWNED_APPROVAL_DENIED/);
  await assert.rejects(denied("provision", {}), /OWNED_APPROVAL_STALE/);
});

test("double approval is rejected while the original review is open", async () => {
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  const approve = ownedApproval(
    "run",
    10,
    () => pending,
    async () => {},
    () => 0,
  );
  const first = approve("provision", {});
  await assert.rejects(approve("provision", {}), /OWNED_APPROVAL_STALE/);
  release(true);
  await first;
});

test("owned execution excludes same-root reentry and releases after failure", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-owned-"));
  try {
    await assert.rejects(
      withOwnedRun(root, async () => {
        await assert.rejects(
          withOwnedRun(root, async () => assert.fail("reentered")),
          /OWNED_RUN_BUSY/,
        );
        throw Error("intentional");
      }),
      /intentional/,
    );
    assert.equal(await withOwnedRun(root, async () => 42), 42);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
