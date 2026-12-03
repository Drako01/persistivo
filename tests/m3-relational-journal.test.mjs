import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createRelationalJournal,
  reviewRelationalJournal,
} from "../dist/packages/adapters/src/relational-journal.js";

const plan = "a".repeat(64);
const target = "b".repeat(64);
const sql = "c".repeat(64);
async function run(operation) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-journal-"));
  try {
    const journal = await createRelationalJournal(root, "sqlite", plan);
    const append = (stage, phase, result = null, statementSha256 = null) =>
      journal.append({
        stage,
        phase,
        result,
        statementSha256,
        targetSha256:
          phase === "start" || phase.startsWith("provision-") ? null : target,
      });
    await append("provision", "start");
    await append("provision", "provision-intent", null, sql);
    await append("provision", "provision-result", "OK", sql);
    await append("provision", "target");
    await operation(append, () => reviewRelationalJournal(root, journal.runId));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("journal distinguishes interruption, uncertain effects and cleanup", async () => {
  await run(async (append, review) => {
    assert.equal((await review()).lifecycle, "INTERRUPTED");
    await append("setup", "snapshot-before", "OK", sql);
    await append("setup", "intent", null, sql);
    assert.equal((await review()).lifecycle, "UNKNOWN");
    await append("setup", "observed", "FAIL", sql);
    await append("cleanup", "cleanup-start");
    assert.equal((await review()).lifecycle, "CLEANUP_PENDING");
    await append("cleanup", "cleanup-result", "OK");
    await append("cleanup", "terminal", "FAIL");
    const result = await review();
    assert.equal(result.lifecycle, "COMPLETED");
    assert.equal(result.residual, false);
    assert.equal(result.terminalResult, "FAIL");
    assert.equal(result.cleanupAuthority, false);
    assert.equal(result.resumeAllowed, false);
  });
});

test("journal refuses stage skips and false successful terminals", async () => {
  await run(async (append) => {
    await assert.rejects(
      append("up", "intent", null, sql),
      /RELATIONAL_JOURNAL_STAGE_ORDER/,
    );
  });
  await run(async (append) => {
    await append("cleanup", "cleanup-start");
    await append("cleanup", "cleanup-result", "OK");
    await assert.rejects(
      append("cleanup", "terminal", "OK"),
      /RELATIONAL_JOURNAL_TERMINAL/,
    );
  });
});

test("journal validates exact order with and without recovery stages", async () => {
  for (const stages of [
    ["setup", "up", "backup"],
    ["setup", "up", "down", "forward", "backup"],
  ]) {
    await run(async (append, review) => {
      for (const stage of stages) {
        if (stage !== "backup")
          await append(stage, "snapshot-before", "OK", sql);
        await append(stage, "intent", null, sql);
        await append(stage, "observed", "OK", sql);
        if (stage !== "backup")
          await append(stage, "snapshot-after", "OK", sql);
      }
      await append("cleanup", "cleanup-start");
      await append("cleanup", "cleanup-result", "OK");
      await append("cleanup", "terminal", "OK");
      const result = await review();
      assert.equal(result.lifecycle, "COMPLETED");
      assert.equal(result.residual, false);
      assert.equal(result.stageObservations.backup, 1);
      assert.equal(result.release, "INCONCLUSIVE");
    });
  }
});

test("uncertain cleanup cannot produce a PASS even with valid SQL", async () => {
  await run(async (append, review) => {
    for (const stage of ["setup", "up", "backup"]) {
      if (stage !== "backup") await append(stage, "snapshot-before", "OK", sql);
      await append(stage, "intent", null, sql);
      await append(stage, "observed", "OK", sql);
      if (stage !== "backup") await append(stage, "snapshot-after", "OK", sql);
    }
    await append("cleanup", "cleanup-start");
    await append("cleanup", "cleanup-result", "UNKNOWN");
    await append("cleanup", "terminal", "UNKNOWN");
    assert.equal((await review()).lifecycle, "CLEANUP_PENDING");
    assert.equal((await review()).residual, true);
  });
});

test("a crash after durable provisioning intent has no execution authority", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-provision-"));
  try {
    const journal = await createRelationalJournal(root, "mysql", plan);
    const base = { stage: "provision", targetSha256: null, result: null };
    await journal.append({ ...base, phase: "start", statementSha256: null });
    await journal.append({
      ...base,
      phase: "provision-intent",
      statementSha256: sql,
    });
    const pending = await reviewRelationalJournal(root, journal.runId);
    assert.equal(pending.pending, true);
    assert.equal(pending.residual, true);
    assert.equal(pending.lifecycle, "UNKNOWN");
    assert.equal(pending.cleanupAuthority, false);
    await assert.rejects(
      journal.append({
        ...base,
        phase: "target",
        statementSha256: null,
        targetSha256: target,
      }),
      /RELATIONAL_JOURNAL_TARGET/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
