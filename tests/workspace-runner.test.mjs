import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  mkdir,
  writeFile,
  readdir,
  readFile,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildWorkspacePlan } from "../dist/packages/adapters/src/workspace-plan.js";
import { runWorkspaceStatements } from "../dist/packages/adapters/src/workspace-runner.js";
import {
  createWorkspaceJournal,
  readWorkspaceJournal,
} from "../dist/packages/adapters/src/workspace-journal-store.js";
async function fixture(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-workspace-runner-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "persistivo.json"),
      JSON.stringify({
        schemaVersion: 1,
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
        mode: "offline",
      }),
    );
    await writeFile(
      join(root, "migrations", "1_a.sql"),
      "CREATE TABLE private_canary (id integer PRIMARY KEY); ALTER TABLE private_canary ADD COLUMN active boolean;",
    );
    await fn(root, await buildWorkspacePlan(root, "persistivo.json"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
function mock(options = {}) {
  let calls = 0,
    closed = 0;
  return {
    get calls() {
      return calls;
    },
    get closed() {
      return closed;
    },
    current: async () => options.staleAt !== calls,
    cancelled: () => options.cancelAt === calls,
    remaining: () => 10000,
    statementTimeoutMs: 1000,
    open: async (allowed) => ({
      execute: async (sql, ms) => {
        assert.equal(sql, allowed[calls]);
        assert.equal(ms, 1000);
        calls++;
        return options.failAt === calls
          ? { kind: "sql-error", sqlState: "23502" }
          : options.unknownAt === calls
            ? { kind: "unknown" }
            : { kind: "success" };
      },
      close: async () => {
        closed++;
        return !options.closeFailure;
      },
    }),
  };
}
test("every reviewed mutation has persisted intent and observation, private identifiers excluded", async () =>
  fixture(async (root, p) => {
    const m = mock(),
      j = await createWorkspaceJournal(root, p.planSha256, p.steps),
      r = await runWorkspaceStatements(p, m, j.append);
    assert.equal(r.result, "PASS");
    assert.equal(r.completed, 4);
    assert.equal(r.commitAcknowledged, true);
    assert.equal(m.closed, 1);
    const review = await readWorkspaceJournal(
      root,
      j.runId,
      p.planSha256,
      p.steps,
    );
    assert.equal(review.claimedResult, "PASS");
    assert.equal(review.entries, 8);
    for (const f of (await readdir(root)).filter((s) =>
      s.startsWith("workspace-"),
    ))
      assert.doesNotMatch(
        await readFile(join(root, f), "utf8"),
        /private_canary|CREATE TABLE/,
      );
  }));
for (const [options, result] of [
  [{ failAt: 1 }, "FAIL"],
  [{ unknownAt: 1 }, "INCONCLUSIVE"],
  [{ staleAt: 1 }, "INCONCLUSIVE"],
  [{ cancelAt: 1 }, "INCONCLUSIVE"],
  [{ closeFailure: true }, "INCONCLUSIVE"],
])
  test(
    "workspace runner stops or blocks " + JSON.stringify(options),
    async () =>
      fixture(async (root, p) => {
        const m = mock(options),
          j = await createWorkspaceJournal(root, p.planSha256, p.steps),
          r = await runWorkspaceStatements(p, m, j.append);
        assert.equal(r.result, result);
        assert.equal(m.closed, 1);
        if (!options.closeFailure) assert.equal(m.calls, 1);
      }),
  );
test("failed intent prevents execution, tampered compiled SQL blocks before opening", async () =>
  fixture(async (root, p) => {
    const m = mock();
    const r = await runWorkspaceStatements(p, m, async () => {
      throw Error("disk");
    });
    assert.equal(r.persisted, false);
    assert.equal(m.calls, 0);
    p.steps[0].sql = "DROP TABLE public.external";
    const bad = await runWorkspaceStatements(p, m, async () => {});
    assert.equal(bad.result, "INCONCLUSIVE");
    assert.equal(m.calls, 0);
  }));

test("workspace recovery review binds the current source and never authorizes replay", async () =>
  fixture(async (root, p) => {
    const { dispatch } = await import("../dist/packages/cli/src/commands.js");
    const j = await createWorkspaceJournal(root, p.planSha256, p.steps);
    await j.append({
      ordinal: 1,
      compiledSha256: p.steps[0].compiledSha256,
      phase: "intent",
      result: null,
      sqlState: null,
    });
    const result = await dispatch([
      "workspace-review",
      root,
      "persistivo.json",
      j.runId,
    ]);
    assert.equal(result.code, 4);
    const review = JSON.parse(result.stdout);
    assert.equal(review.recovery, "INSPECT_OWNED_TARGET");
    assert.equal(review.resumeAuthorized, false);
    assert.equal(review.targetVerified, false);
    assert.equal(review.release, "INCONCLUSIVE");
    await writeFile(
      join(root, "migrations", "1_a.sql"),
      "CREATE TABLE private_canary (id integer PRIMARY KEY);",
    );
    const stale = await dispatch([
      "workspace-review",
      root,
      "persistivo.json",
      j.runId,
    ]);
    assert.equal(stale.stdout, "");
    assert.equal(stale.stderr, "OFFLINE_OPERATION_BLOCKED\n");
    assert.equal(
      (await dispatch(["workspace-review", root, "persistivo.json"])).code,
      2,
    );
  }));
test("workspace recovery distinguishes failure, incomplete and complete journals", async () =>
  fixture(async (root, p) => {
    const { reviewWorkspaceRun } = await import(
      "../dist/packages/adapters/src/workspace-recovery-review.js"
    );
    for (const [options, expected] of [
      [{ failAt: 1 }, "REVIEW_FAILURE"],
      [{ unknownAt: 1 }, "INSPECT_OWNED_TARGET"],
      [{ cancelAt: 1 }, "INSPECT_INCOMPLETE_RUN"],
      [{}, "VERIFY_FINAL_STATE"],
    ]) {
      const j = await createWorkspaceJournal(root, p.planSha256, p.steps);
      await runWorkspaceStatements(p, mock(options), j.append);
      const report = await reviewWorkspaceRun(root, "persistivo.json", j.runId);
      assert.equal(report.recovery, expected);
      assert.equal(report.resumeAuthorized, false);
    }
  }));

test("commit intent without acknowledgement cannot produce PASS", async () =>
  fixture(async (root, p) => {
    const j = await createWorkspaceJournal(root, p.planSha256, p.steps),
      m = mock({ unknownAt: p.steps.length }),
      r = await runWorkspaceStatements(p, m, j.append);
    assert.equal(r.result, "INCONCLUSIVE");
    assert.equal(r.commitAcknowledged, false);
    assert.equal(r.completed, p.steps.length - 1);
    const review = await readWorkspaceJournal(
      root,
      j.runId,
      p.planSha256,
      p.steps,
    );
    assert.equal(review.claimedResult, "INCONCLUSIVE");
    assert.equal(review.unknown, true);
  }));

test("cancel in flight aborts session, records uncertainty and never sends COMMIT", async () =>
  fixture(async (root, p) => {
    let cancelled = false,
      abort,
      seen = [];
    const j = await createWorkspaceJournal(root, p.planSha256, p.steps);
    const r = await runWorkspaceStatements(
      p,
      {
        current: async () => true,
        cancelled: () => cancelled,
        remaining: () => 10000,
        statementTimeoutMs: 1000,
        open: async () => ({
          execute: async (sql) => {
            seen.push(sql);
            if (sql === "BEGIN") return { kind: "success" };
            return new Promise((resolve) => {
              abort = () => resolve({ kind: "unknown" });
              setTimeout(() => {
                cancelled = true;
              }, 10);
            });
          },
          abort: () => abort?.(),
          close: async () => false,
        }),
      },
      j.append,
    );
    assert.equal(r.result, "INCONCLUSIVE");
    assert.equal(r.cancellationObserved, true);
    assert.equal(r.commitAcknowledged, false);
    assert.ok(!seen.includes("COMMIT"));
    const review = await readWorkspaceJournal(
      root,
      j.runId,
      p.planSha256,
      p.steps,
    );
    assert.equal(review.unknown, true);
  }));

test("nontransactional DDL has separate durable boundaries and stops with partial outcome", async () =>
  fixture(async (root) => {
    await writeFile(
      join(root, "migrations", "1_a.sql"),
      "CREATE TABLE orders (id integer PRIMARY KEY); CREATE INDEX CONCURRENTLY ix ON orders (id); ALTER TABLE orders ADD COLUMN active boolean;",
    );
    const p = await buildWorkspacePlan(root, "persistivo.json");
    assert.equal(p.manifest.transaction, "segmented");
    assert.equal(p.steps.length, 7);
    assert.equal(p.steps[0].sql, "BEGIN");
    assert.equal(p.steps[2].sql, "COMMIT");
    assert.match(p.steps[3].sql, /CONCURRENTLY/);
    assert.equal(p.steps[4].sql, "BEGIN");
    for (const options of [{ failAt: 4 }, { unknownAt: 4 }, { failAt: 6 }]) {
      const j = await createWorkspaceJournal(root, p.planSha256, p.steps),
        run = await runWorkspaceStatements(p, mock(options), j.append);
      assert.notEqual(run.result, "PASS");
      assert.ok(run.durableBoundaries >= 1);
      assert.equal(run.potentialPartialEffect, true);
      assert.equal(run.commitAcknowledged, false);
      const { reviewWorkspaceRun } = await import(
        "../dist/packages/adapters/src/workspace-recovery-review.js"
      );
      const review = await reviewWorkspaceRun(root, "persistivo.json", j.runId);
      assert.equal(review.potentialPartialEffect, true);
      assert.equal(review.resumeAuthorized, false);
    }
    const j = await createWorkspaceJournal(root, p.planSha256, p.steps),
      run = await runWorkspaceStatements(p, mock(), j.append);
    assert.equal(run.result, "PASS");
    assert.equal(run.durableBoundaries, 3);
    assert.equal(run.potentialPartialEffect, false);
  }));

test("ENOSPC after a statement effect leaves a pending intent and forbids continuation", async () =>
  fixture(async (root, p) => {
    const m = mock(),
      j = await createWorkspaceJournal(root, p.planSha256, p.steps);
    const report = await runWorkspaceStatements(p, m, async (e) => {
      if (m.calls > 0)
        throw Object.assign(Error("disk full"), { code: "ENOSPC" });
      await j.append(e);
    });
    assert.equal(m.calls, 1);
    assert.equal(report.persisted, false);
    assert.notEqual(report.result, "PASS");
    const { reviewWorkspaceRun } = await import(
      "../dist/packages/adapters/src/workspace-recovery-review.js"
    );
    const review = await reviewWorkspaceRun(root, "persistivo.json", j.runId);
    assert.equal(review.resumeAuthorized, false);
    assert.equal(review.recovery, "INSPECT_OWNED_TARGET");
  }));
