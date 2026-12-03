// Explicit integration entry point. Requires an already installed official, digest-addressed image.
// Never accepts a remote endpoint, existing database, container or non-synthetic data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  serverPolicy,
  verifyServerTarget,
} from "../../dist/packages/core/src/server-runtime-policy.js";
import {
  mkdtemp,
  writeFile,
  rm,
  realpath,
  readdir,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rehearseServer } from "../../dist/packages/adapters/src/server-runtime.js";
import { reviewRelationalJournal } from "../../dist/packages/adapters/src/relational-journal.js";
const [engine, version, imageDigest] = process.argv.slice(2);
assert.ok(
  engine === "mysql" || engine === "mariadb",
  "Expected mysql or mariadb",
);
assert.match(version ?? "", /^\d+\.\d+\.\d+$/);
assert.match(imageDigest ?? "", /^sha256:[a-f0-9]{64}$/);
const dir = await mkdtemp(
  join(await realpath(tmpdir()), "persistivo-server-test-"),
);
const col = (name, type = "integer", nullable = false, primary = false) => ({
  name,
  type,
  nullable,
  primary,
});
const add = {
  kind: "add-column",
  table: "orders",
  column: col("currency", "text", true),
};
const fill = {
  kind: "backfill-null",
  table: "orders",
  column: "currency",
  value: "ARS",
};
const plan = {
  schemaVersion: 1,
  engine,
  version,
  setup: [
    {
      kind: "create-table",
      table: "orders",
      columns: [col("id", "integer", false, true), col("amount")],
    },
    {
      kind: "insert",
      table: "orders",
      columns: ["id", "amount"],
      values: [1, 10],
    },
  ],
  up: [add, fill],
  down: [{ kind: "drop-column", table: "orders", column: "currency" }],
  forward: [add, fill],
  beforeChecks: [
    { id: "rows", kind: "count", table: "orders", expected: 1 },
    { id: "sum", kind: "sum", table: "orders", column: "amount", expected: 10 },
  ],
  afterChecks: [
    { id: "rows", kind: "count", table: "orders", expected: 1 },
    { id: "sum", kind: "sum", table: "orders", column: "amount", expected: 10 },
    {
      id: "filled",
      kind: "null-count",
      table: "orders",
      column: "currency",
      expected: 0,
    },
  ],
};
try {
  await writeFile(join(dir, "plan.json"), JSON.stringify(plan));
  const phases = [];
  const report = await rehearseServer(
    dir,
    "plan.json",
    imageDigest,
    async (r) => {
      phases.push(r.phase);
      assert.match(r.digest, /^[a-f0-9]{64}$/);
      return true;
    },
  );
  console.log(JSON.stringify(report));
  assert.equal(report.result, "PASS");
  assert.equal(report.backupVerified, true);
  assert.match(report.backupSha256, /^[a-f0-9]{64}$/);
  assert.ok(report.stages.every((s) => s.lockSamples.length > 0));
  assert.equal(report.cleanup, "CLEANED");
  assert.equal(report.journalPersisted, true);
  assert.deepEqual(phases, ["provision", "execute"]);
  assert.deepEqual(
    report.stages.map((s) => s.stage),
    ["setup", "up", "down", "forward"],
  );
  assert.equal(report.stages[1].implicitCommits, 1);
  assert.equal(report.stages[1].rollbackVerified, false);
  assert.equal(
    report.stages[0].snapshot.schemaSha256,
    report.stages[2].snapshot.schemaSha256,
  );
  assert.equal(
    report.stages[1].snapshot.dataSha256,
    report.stages[3].snapshot.dataSha256,
  );
  const journal = await reviewRelationalJournal(dir, report.runId);
  assert.equal(journal.terminal, true);
  assert.equal(journal.pending, false);
  assert.equal(journal.resumeAllowed, false);
  const duplicate = {
    kind: "insert",
    table: "orders",
    columns: ["id", "amount"],
    values: [1, 20],
  };
  const first = {
    kind: "insert",
    table: "orders",
    columns: ["id", "amount"],
    values: [2, 20],
  };
  for (const ddl of [false, true]) {
    const failed = {
      ...plan,
      up: [...(ddl ? [add] : []), first, duplicate],
      down: [],
      forward: [],
    };
    await writeFile(join(dir, "plan.json"), JSON.stringify(failed));
    const negative = await rehearseServer(
      dir,
      "plan.json",
      imageDigest,
      async () => true,
    );
    console.log(JSON.stringify(negative));
    assert.equal(negative.result, "FAIL");
    assert.equal(negative.cleanup, "CLEANED");
    assert.equal(negative.stages[1].groupRollbacks, 1);
    assert.equal(negative.stages[1].partialEffects, ddl);
    assert.equal(negative.stages[1].rollbackVerified, !ddl);
    assert.equal(negative.backupVerified, false);
  }
  await writeFile(join(dir, "plan.json"), JSON.stringify(plan));
  const cancelRoot = await mkdtemp(join(dir, "cancel-"));
  try {
    await writeFile(join(cancelRoot, "plan.json"), JSON.stringify(plan));
    const controller = new AbortController();
    let timer,
      busy = false,
      interrupted = false;
    try {
      const cancelled = await rehearseServer(
        cancelRoot,
        "plan.json",
        imageDigest,
        async (review) => {
          if (review.phase === "execute")
            timer = setInterval(async () => {
              if (busy || controller.signal.aborted) return;
              busy = true;
              try {
                for (const name of await readdir(cancelRoot)) {
                  if (!/^relational-[a-f0-9]{32}-[0-9]{3}\.json$/.test(name))
                    continue;
                  const e = JSON.parse(
                    await readFile(join(cancelRoot, name), "utf8"),
                  );
                  if (e.stage === "up" && e.phase === "intent") {
                    interrupted = true;
                    controller.abort();
                    break;
                  }
                }
              } catch {
              } finally {
                busy = false;
              }
            }, 10);
          return true;
        },
        controller.signal,
      );
      assert.equal(interrupted, true);
      assert.notEqual(cancelled.result, "PASS");
      assert.equal(cancelled.cleanup, "CLEANED");
      assert.equal(
        (await reviewRelationalJournal(cancelRoot, cancelled.runId))
          .resumeAllowed,
        false,
      );
    } finally {
      if (timer) clearInterval(timer);
    }
  } finally {
    await rm(cancelRoot, { recursive: true, force: true });
  }
  // Actual process/connection loss: stop only the exact verified synthetic target
  // after the journal records the first up intent. No retry or automatic replay.
  const lostRoot = await mkdtemp(join(dir, "lost-"));
  try {
    const lossPlan = {
      ...plan,
      up: [
        {
          kind: "update-equal",
          table: "orders",
          column: "amount",
          value: 11,
          whereColumn: "id",
          whereValue: 1,
        },
      ],
      down: [],
      forward: [],
      afterChecks: [
        { id: "rows", kind: "count", table: "orders", expected: 1 },
      ],
    };
    await writeFile(join(lostRoot, "plan.json"), JSON.stringify(lossPlan));
    let timer,
      busy = false,
      stopped = false,
      fault;
    try {
      const lost = await rehearseServer(
        lostRoot,
        "plan.json",
        imageDigest,
        async (review) => {
          if (review.phase === "execute") {
            const target = review.details.targets[0],
              policy = serverPolicy(lossPlan, imageDigest);
            timer = setInterval(async () => {
              if (busy || stopped || fault) return;
              busy = true;
              try {
                for (const name of await readdir(lostRoot)) {
                  if (!/^relational-[a-f0-9]{32}-[0-9]{3}\.json$/.test(name))
                    continue;
                  const e = JSON.parse(
                    await readFile(join(lostRoot, name), "utf8"),
                  );
                  if (e.stage !== "up" || e.phase !== "intent") continue;
                  const raw = JSON.parse(
                    execFileSync(
                      "docker",
                      ["container", "inspect", target.id],
                      { encoding: "utf8", timeout: 5000 },
                    ),
                  );
                  assert.equal(verifyServerTarget(raw, target, policy), true);
                  execFileSync("docker", ["container", "kill", target.id], {
                    timeout: 5000,
                  });
                  stopped = true;
                  break;
                }
              } catch (e) {
                fault = e;
              } finally {
                busy = false;
              }
            }, 5);
          }
          return true;
        },
      );
      if (fault) throw fault;
      assert.equal(stopped, true);
      assert.equal(lost.result, "INCONCLUSIVE");
      assert.equal(lost.cleanup, "CLEANED");
      const reviewed = await reviewRelationalJournal(lostRoot, lost.runId);
      assert.equal(reviewed.resumeAllowed, false);
      assert.notEqual(reviewed.terminalResult, "OK");
    } finally {
      if (timer) clearInterval(timer);
    }
  } finally {
    await rm(lostRoot, { recursive: true, force: true });
  }
  // Real M3 shared synthetic commerce, including native DECIMAL and FK checks.
  for (const profile of ["commerce", "duplicate-reference"]) {
    const commercePlan = {
      ...plan,
      fixture: { schemaVersion: 1, seed: 123, rows: 8, clock: "2026-01-02T03:04:05.000Z", profile },
      setup: [],
      up: [{ kind: "create-index", table: "m3_orders", index: "m3_unique_reference", columns: ["reference"], unique: true }],
      down: [], forward: [], beforeChecks: [], afterChecks: [],
    };
    await writeFile(join(dir, "plan.json"), JSON.stringify(commercePlan));
    const observed = await rehearseServer(dir, "plan.json", imageDigest, async () => true);
    assert.equal(observed.result, profile === "commerce" ? "PASS" : "FAIL");
    assert.equal(observed.cleanup, "CLEANED");
    assert.equal(observed.stages[0].checks.length, 12);
    const probes = (await reviewRelationalJournal(dir, observed.runId)).rejectionProbes;
    assert.equal(probes.length, 3);
    assert.ok(probes.every(probe => probe.observedCode === "23000" && probe.expectedCode === "23000"));
    assert.deepEqual(probes.map(p=>p.observedEngineCode),["1062","1452","1048"]);
    if (profile === "duplicate-reference") assert.equal(observed.backupVerified, false);
  }
  await writeFile(join(dir, "plan.json"), JSON.stringify(plan));
  const denied = await rehearseServer(
    dir,
    "plan.json",
    imageDigest,
    async () => false,
  );
  assert.equal(denied.result, "BLOCKED");
  assert.equal(denied.cleanup, "NOT_REQUIRED");
} finally {
  await rm(dir, { recursive: true, force: true });
}
