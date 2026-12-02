import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  writeFile,
  readFile,
  readdir,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { qualifyRuntime } from "../dist/packages/adapters/src/runtime-qualification.js";
import { backupProgram } from "../dist/packages/adapters/src/postgres-backup-program.js";
import { fixtureProgram } from "../dist/packages/adapters/src/postgres-runtime-program.js";
import {
  createRuntimeJournal,
  readRuntimeJournal,
} from "../dist/packages/adapters/src/runtime-journal-store.js";
import {
  persistRuntimeEvidence,
  readRuntimeEvidence,
  runtimeHistory,
  compareRuntimeRuns,
} from "../dist/packages/adapters/src/runtime-evidence-store.js";
import {
  parseRuntimeEvidence,
  runtimeMarkdown,
  runtimeJUnit,
  checkIds,
} from "../dist/packages/core/src/runtime-evidence.js";
import { config, digest, id, mockDocker } from "./runtime-test-fixtures.mjs";
async function withRoot(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-backup-")),
  );
  try {
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
async function run(root, options = {}, hash = digest) {
  const j = await createRuntimeJournal(root),
    m = mockDocker(options);
  const report = await qualifyRuntime(
    m.run,
    config,
    hash,
    m.approve,
    m.guard,
    undefined,
    j.append,
  );
  const artifact = await persistRuntimeEvidence(root, j.runId, report);
  return { ...m, report, artifact, runId: j.runId };
}
test("backup commands are fixed, approved, local and only restore into separate fixture database", async () => {
  const m = mockDocker();
  const r = await qualifyRuntime(m.run, config, digest, m.approve, m.guard);
  assert.equal(r.result, "PASS");
  assert.equal(r.backupScope, "same-owned-container-distinct-database");
  assert.deepEqual(
    m.reviews.map((x) => x.details.backupProgram),
    [backupProgram, backupProgram],
  );
  for (const step of backupProgram)
    assert.ok(
      m.calls.some(
        (a) =>
          JSON.stringify(a) ===
          JSON.stringify(["container", "exec", id, ...step.argv]),
      ),
    );
  assert.ok(backupProgram[2].argv.includes("--single-transaction"));
  assert.ok(backupProgram[2].argv.includes("persistivo_restore_fixture"));
  assert.match(
    fixtureProgram.find((x) => x.id === "constraint-failure").sql,
    /DO \$persistivo\$.*END \$persistivo\$/,
  );
  assert.equal(m.calls.filter((a) => a[1] === "create").length, 1);
  assert.equal(
    m.calls.some((a) => a[1] === "cp"),
    false,
  );
});
test("restore failure stops verification and cleans owned target without reporting pass", async () => {
  const m = mockDocker({ backupError: "backup-restore" });
  const r = await qualifyRuntime(m.run, config, digest, m.approve, m.guard);
  assert.equal(r.result, "INCONCLUSIVE");
  assert.equal(r.cleanup, "CLEANED");
  assert.equal(
    r.checks.some((c) => c.id === "backup-verify"),
    false,
  );
  assert.equal(
    m.calls.some((a) => a[3] === "pg_restore"),
    true,
  );
  assert.equal(
    m.calls.some(
      (a) => a[3] === "psql" && a.includes("persistivo_restore_fixture"),
    ),
    false,
  );
});
test("restored invariant mismatch is FAIL and prevents release", async () => {
  const m = mockDocker({ backupMismatch: "backup-verify" });
  const r = await qualifyRuntime(m.run, config, digest, m.approve, m.guard);
  assert.equal(r.result, "FAIL");
  assert.equal(r.checks.at(-1).id, "backup-verify");
  assert.equal(r.release, "INCONCLUSIVE");
});
test("terminal evidence reconciles all checks and chain, remains unverified and immutable", async () =>
  withRoot(async (root) => {
    const r = await run(root),
      e = await readRuntimeEvidence(root, r.runId),
      j = await readRuntimeJournal(root, r.runId);
    assert.equal(e.counts.pass, 16);
    assert.equal(e.chainSha256, j.chainSha256);
    assert.equal(e.evidenceSha256, r.artifact.evidenceSha256);
    assert.equal(e.verdict, "BLOCKED");
    assert.equal(j.schemaVersion, 2);
    assert.equal(e.release, "INCONCLUSIVE");
    assert.equal(e.executable, false);
    await assert.rejects(
      persistRuntimeEvidence(root, r.runId, r.report),
      /EEXIST/,
    );
    const raw = await readFile(
      join(root, "runtime-evidence-" + r.runId + ".json"),
      "utf8",
    );
    assert.doesNotMatch(
      raw,
      /CREATE TABLE|persistivo_fixture|CANARY|local-daemon/,
    );
    assert.match(runtimeMarkdown(e), /Global release: INCONCLUSIVE/);
    assert.match(runtimeJUnit(e), /errors="1"/);
  }));
test("corrupted report, wrong chain and mismatched config are detected", async () =>
  withRoot(async (root) => {
    const r = await run(root),
      file = join(root, "runtime-evidence-" + r.runId + ".json"),
      raw = JSON.parse(await readFile(file, "utf8"));
    for (const patch of [
      { chainSha256: "f".repeat(64) },
      { configSha256: "f".repeat(64) },
      { checks: raw.checks.slice(1) },
      { cleanup: "UNKNOWN" },
      { result: "BLOCKED" },
      { policyVersion: "unknown" },
      { extra: "CANARY" },
    ]) {
      await writeFile(file, JSON.stringify({ ...raw, ...patch }));
      await assert.rejects(readRuntimeEvidence(root, r.runId));
    }
    const h = await runtimeHistory(root);
    assert.equal(h.counts.corrupt, 1);
    assert.equal(h.counts.evidence, 0);
  }));
test("comparison distinguishes regression, resolved, unknown and incomparable", async () =>
  withRoot(async (root) => {
    const a = await run(root),
      b = await run(root, { backupMismatch: "backup-verify" }),
      c = await run(root, { backupError: "backup-restore" }),
      d = await run(root, {}, "f".repeat(64));
    assert.equal(
      (await compareRuntimeRuns(root, a.runId, b.runId)).counts.regression,
      1,
    );
    assert.equal(
      (await compareRuntimeRuns(root, b.runId, a.runId)).counts.resolved,
      1,
    );
    assert.equal(
      (await compareRuntimeRuns(root, a.runId, c.runId)).counts.unknown,
      2,
    );
    const incomparable = await compareRuntimeRuns(root, a.runId, d.runId);
    assert.equal(incomparable.comparable, false);
    assert.equal(incomparable.counts.unknown, 16);
  }));
test("history distinguishes interrupted, terminal, residual and corrupt runs", async () =>
  withRoot(async (root) => {
    const a = await run(root),
      b = await run(root, { createError: true }),
      j = await createRuntimeJournal(root);
    await j.append({
      phase: "preflight",
      at: "2026-12-01T20:00:00.000Z",
      configSha256: digest,
      planSha256: null,
      executionSha256: null,
      targetSha256: null,
      result: null,
      cleanup: null,
    });
    const fake = "f".repeat(32);
    await writeFile(join(root, "runtime-evidence-" + fake + ".json"), "{}");
    const h = await runtimeHistory(root);
    assert.deepEqual(h.counts, {
      total: 4,
      interrupted: 1,
      corrupt: 1,
      residual: 1,
      evidence: 2,
    });
    assert.equal(h.runs.find((x) => x.runId === a.runId).status, "TERMINAL");
    assert.equal(h.runs.find((x) => x.runId === b.runId).residual, true);
    assert.equal(h.runs.find((x) => x.runId === j.runId).evidence, false);
  }));
test("legacy v1 checkpoint prefix stays readable, v2 backup phase cannot enter v1 chain", async () =>
  withRoot(async (root) => {
    const j = await createRuntimeJournal(root);
    await j.append({
      phase: "preflight",
      at: "2026-12-01T20:00:00.000Z",
      configSha256: digest,
      planSha256: null,
      executionSha256: null,
      targetSha256: null,
      result: null,
      cleanup: null,
    });
    const file = join(root, (await readdir(root))[0]),
      raw = JSON.parse(await readFile(file, "utf8"));
    raw.schemaVersion = 1;
    await writeFile(file, JSON.stringify(raw));
    const old = await readRuntimeJournal(root, j.runId);
    assert.equal(old.schemaVersion, 1);
    assert.equal(old.interrupted, true);
    const hash = createHash("sha256")
      .update(await readFile(file))
      .digest("hex");
    const illegal = {
      ...raw,
      seq: 2,
      previousSha256: hash,
      checkpoint: { ...raw.checkpoint, phase: "backup-dump" },
    };
    await writeFile(
      join(root, "runtime-" + j.runId + "-002.json"),
      JSON.stringify(illegal),
    );
    await assert.rejects(readRuntimeJournal(root, j.runId));
  }));
test("strict report rejects forged success and nonprefix checks", () => {
  const e = {
    schemaVersion: 1,
    kind: "runtime-evidence",
    runId: "a".repeat(32),
    policyVersion: "postgres16-linux-probe-v2",
    backupScope: "same-owned-container-distinct-database",
    chainSha256: digest,
    configSha256: digest,
    planSha256: digest,
    executionSha256: digest,
    result: "PASS",
    cleanup: "CLEANED",
    cancelled: false,
    elapsedMs: 1,
    checks: checkIds.map((id) => ({ id, result: "PASS" })),
  };
  assert.equal(parseRuntimeEvidence(e).checks.length, 16);
  for (const patch of [
    { checks: [] },
    { checks: [{ id: "setup", result: "PASS" }] },
    { cancelled: true },
    { cleanup: "UNKNOWN" },
    { elapsedMs: -1 },
    { backupScope: "independent-target" },
    { result: "FAIL" },
  ])
    assert.throws(() => parseRuntimeEvidence({ ...e, ...patch }));
});
