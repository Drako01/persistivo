import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  readdir,
  readFile,
  writeFile,
  unlink,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  createRuntimeJournal,
  readRuntimeJournal,
} from "../dist/packages/adapters/src/runtime-journal-store.js";
import { qualifyRuntime } from "../dist/packages/adapters/src/runtime-qualification.js";
import {
  runtimePhases,
  parseRuntimeCheckpoint,
  inspectRuntimeJournal,
} from "../dist/packages/core/src/runtime-journal.js";
import { config, digest, id, mockDocker } from "./runtime-test-fixtures.mjs";
const h = "a".repeat(64),
  p = "b".repeat(64),
  x = "c".repeat(64);
const at = "2026-12-01T20:00:00.000Z";
const cp = (phase, extra = {}) => ({
  phase,
  at,
  configSha256: digest,
  planSha256: null,
  executionSha256: null,
  targetSha256: null,
  result: null,
  cleanup: null,
  ...extra,
});
async function inRoot(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-runtime-journal-")),
  );
  try {
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test("immutable checkpoints detect interruption before create and uncertain resource after intent", async () =>
  inRoot(async (root) => {
    const j = await createRuntimeJournal(root);
    await j.append(cp("preflight"));
    let r = await readRuntimeJournal(root, j.runId);
    assert.equal(r.interrupted, true);
    assert.equal(r.residual, false);
    await j.append(cp("provision-approval"));
    await j.append(cp("create", { planSha256: p }));
    r = await readRuntimeJournal(root, j.runId);
    assert.equal(r.entries, 3);
    assert.equal(r.residual, true);
    assert.equal(r.cleanupAuthorized, false);
    assert.equal(r.resumeAuthorized, false);
    assert.equal((await readdir(root)).length, 3);
  }));
test("full mocked qualification persists legal terminal chain before and after each operation", async () =>
  inRoot(async (root) => {
    const j = await createRuntimeJournal(root),
      m = mockDocker();
    const r = await qualifyRuntime(
      m.run,
      config,
      digest,
      m.approve,
      m.guard,
      undefined,
      j.append,
    );
    assert.equal(r.result, "PASS");
    assert.equal(r.journalPersisted, true);
    const review = await readRuntimeJournal(root, j.runId);
    assert.equal(review.interrupted, false);
    assert.equal(review.claimedResult, "PASS");
    assert.equal(review.claimedCleanup, "CLEANED");
    assert.equal(review.verdict, "BLOCKED");
    assert.equal(review.entries, runtimePhases.length);
    const files = await readdir(root);
    for (const file of files) {
      const raw = await readFile(join(root, file), "utf8");
      assert.doesNotMatch(
        raw,
        new RegExp(id + "|CREATE TABLE|persistivo_fixture|local-daemon"),
      );
    }
  }));
test("denied second approval records cleanup, no start", async () =>
  inRoot(async (root) => {
    const j = await createRuntimeJournal(root),
      m = mockDocker({ deny: "execute" });
    const r = await qualifyRuntime(
      m.run,
      config,
      digest,
      m.approve,
      m.guard,
      undefined,
      j.append,
    );
    assert.equal(r.result, "BLOCKED");
    assert.equal(r.journalPersisted, true);
    const review = await readRuntimeJournal(root, j.runId);
    assert.equal(review.claimedCleanup, "CLEANED");
    assert.equal(review.residual, false);
  }));
test("unknown create persists residual claim without invented target", async () =>
  inRoot(async (root) => {
    const j = await createRuntimeJournal(root),
      m = mockDocker({ createError: true });
    await qualifyRuntime(
      m.run,
      config,
      digest,
      m.approve,
      m.guard,
      undefined,
      j.append,
    );
    const r = await readRuntimeJournal(root, j.runId);
    assert.equal(r.residual, true);
    assert.equal(r.claimedCleanup, "UNKNOWN");
    assert.equal(r.interrupted, false);
  }));
test("failure to persist create checkpoint prevents mutation", async () => {
  const m = mockDocker();
  const report = await qualifyRuntime(
    m.run,
    config,
    digest,
    m.approve,
    m.guard,
    undefined,
    async (c) => {
      if (c.phase === "create") throw Error("disk failure");
    },
  );
  assert.equal(report.journalPersisted, false);
  assert.equal(
    m.calls.some((a) => a[1] === "create"),
    false,
  );
  assert.notEqual(report.result, "PASS");
});
test("failure to persist a SQL checkpoint stops further SQL but still cleans exact owned target", async () => {
  const m = mockDocker();
  const report = await qualifyRuntime(
    m.run,
    config,
    digest,
    m.approve,
    m.guard,
    undefined,
    async (c) => {
      if (c.phase === "backfill") throw Error("disk failure");
    },
  );
  assert.equal(report.journalPersisted, false);
  assert.equal(report.cleanup, "CLEANED");
  assert.notEqual(report.result, "PASS");
  assert.equal(
    m.calls.some((a) =>
      a.at(-1)?.includes("ALTER COLUMN reference SET NOT NULL"),
    ),
    false,
  );
});
test("corrupt predecessor, missing entry and foreign run identity are blocked", async () =>
  inRoot(async (root) => {
    const j = await createRuntimeJournal(root);
    await j.append(cp("preflight"));
    await j.append(cp("provision-approval"));
    await j.append(cp("create", { planSha256: p }));
    const files = (await readdir(root)).sort(),
      first = join(root, files[0]),
      second = join(root, files[1]),
      raw = await readFile(first, "utf8");
    await writeFile(first, raw + " ");
    await assert.rejects(
      readRuntimeJournal(root, j.runId),
      /INVALID_RUNTIME_JOURNAL/,
    );
    await writeFile(first, raw);
    await unlink(second);
    await assert.rejects(readRuntimeJournal(root, j.runId), /JOURNAL_GAP/);
  }));
test("two runs in one root remain independent; invalid run path never read", async () =>
  inRoot(async (root) => {
    const a = await createRuntimeJournal(root),
      b = await createRuntimeJournal(root);
    await a.append(cp("preflight"));
    await b.append(cp("preflight"));
    await b.append(cp("provision-approval"));
    assert.equal((await readRuntimeJournal(root, a.runId)).entries, 1);
    assert.equal((await readRuntimeJournal(root, b.runId)).entries, 2);
    await assert.rejects(
      readRuntimeJournal(root, "../outside"),
      /INVALID_RUNTIME_JOURNAL/,
    );
  }));
test("illegal phase transitions and forged terminal success are rejected before publication", async () =>
  inRoot(async (root) => {
    const j = await createRuntimeJournal(root);
    await j.append(cp("preflight"));
    await assert.rejects(
      j.append(cp("start", { targetSha256: h, executionSha256: x })),
      /INVALID_RUNTIME_JOURNAL/,
    );
    assert.equal((await readdir(root)).length, 1);
    await assert.rejects(
      j.append(cp("provision-approval")),
      /JOURNAL_WRITE_BLOCKED/,
    );
    const k = await createRuntimeJournal(root);
    await k.append(cp("preflight"));
    await assert.rejects(
      k.append(cp("terminal", { result: "PASS", cleanup: "CLEANED" })),
    );
  }));
for (const change of [
  (c) => (c.extra = "secret"),
  (c) => (c.phase = "arbitrary"),
  (c) => (c.at = "invalid"),
  (c) => (c.configSha256 = "bad"),
  (c) => (c.result = "PASS"),
  (c) => (c.targetSha256 = "raw-id"),
]) {
  test("strict checkpoint rejects invalid data " + change.toString(), () => {
    const c = cp("preflight");
    change(c);
    assert.throws(() => parseRuntimeCheckpoint(c));
  });
}
