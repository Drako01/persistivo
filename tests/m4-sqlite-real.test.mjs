import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  writeFile,
  readFile,
  rm,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { compileRelationalPlan } from "../dist/packages/core/src/relational-plan.js";
import { rehearseRelational } from "../dist/packages/adapters/src/relational-service.js";
import { readRelationalEvidence } from "../dist/packages/adapters/src/relational-evidence.js";
import { reviewM5RelationalRun } from "../dist/packages/adapters/src/m5-evidence-review.js";
import { importM5Report } from "../dist/packages/core/src/m5-evidence.js";
import { reviewRelationalJournal } from "../dist/packages/adapters/src/relational-journal.js";
import {
  m4Plan,
  expandContractPlan,
  backupFaults,
  projection,
  baseFields,
} from "./m4-real-fixture.mjs";

const db = new DatabaseSync(":memory:");
const version = db.prepare("SELECT sqlite_version() AS version").get().version;
db.close();
const plan = () => m4Plan("sqlite", version);
async function withPlan(p, fn) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "persistivo-m4-"));
  try {
    await writeFile(join(root, "plan.json"), JSON.stringify(p));
    await writeFile(join(root, "unrelated.txt"), "keep");
    await fn(root);
    assert.equal(await readFile(join(root, "unrelated.txt"), "utf8"), "keep");
    assert.ok(
      !(await readdir(root)).some((name) =>
        name.startsWith(".persistivo-sqlite-"),
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
const run = (root, approve = async () => true, signal) =>
  rehearseRelational(root, "plan.json", undefined, approve, signal);

test("M4 real SQLite checkpoint, exact digest, lock timeout, idempotence, down and fresh restore", async () => {
  await withPlan(plan(), async (root) => {
    const phases = [];
    const result = await run(root, async (review) => {
      phases.push(review.details.operation ?? review.phase);
      return true;
    });
    assert.equal(result.result, "PASS", JSON.stringify(result));
    assert.equal(result.evidencePersisted, true);
    assert.equal(result.backupVerified, true);
    assert.equal(result.cleanup, "CLEANED");
    assert.equal(phases.at(-1), "independent-restore");
    assert.equal(phases.length, 3);
    const evidence = await readRelationalEvidence(root, result.runId);
    const m5 = await reviewM5RelationalRun(root, result.runId);
    assert.equal(m5.report.engine, "sqlite");
    assert.equal(m5.report.cleanup, "CLEANED");
    assert.equal(m5.report.recovery, "VERIFIED");
    assert.ok(m5.report.startedAt && m5.report.finishedAt);
    assert.ok(
      m5.report.assertions.length > 0 && m5.report.observations.length > 0,
    );
    assert.equal(importM5Report(m5).release, "INCONCLUSIVE");
    assert.equal(evidence.planBinding.bound, true);
    assert.match(evidence.recoveryApprovalSha256, /^[a-f0-9]{64}$/);
    const lock = evidence.checkTrace.find((c) => c.id === "contended");
    assert.equal(lock.actual, 1);
    assert.ok(lock.elapsedMs >= 50);
    assert.match(lock.observedAt, /Z$/);
    assert.equal(
      evidence.checkTrace.find((c) => c.id === "m4_idempotence_repeated")
        .actual,
      0,
    );
    const file = join(root, "m4-restore-approval-" + result.runId + ".json");
    const original = await readFile(file, "utf8");
    await writeFile(file, original + " ");
    await assert.rejects(
      readRelationalEvidence(root, result.runId),
      /M4_RESTORE_RECEIPT_CHANGED/,
    );
    await writeFile(file, original);
    assert.equal(
      (await reviewRelationalJournal(root, result.runId)).resumeAllowed,
      false,
    );
  });
});
test("M4 failed checkpoint rolls back and does not enter restore or repeat", async () => {
  const p = plan();
  p.m4.checkpoints[2].checks[0].expected = 1;
  await withPlan(p, async (root) => {
    const result = await run(root);
    assert.equal(result.result, "FAIL");
    assert.equal(result.stages[1].rollbackVerified, true);
    assert.equal(result.backupVerified, false);
    assert.equal(result.cleanup, "CLEANED");
    assert.equal(result.checkTrace.find((c) => c.id === "pass_one").actual, 0);
    assert.equal(
      result.checkTrace.some((c) => c.id === "pass_two"),
      false,
    );
  });
});
test("M4 restore approval refusal never restores and cleans the owned targets", async () => {
  await withPlan(plan(), async (root) => {
    const result = await run(
      root,
      async (r) => r.details.operation !== "independent-restore",
    );
    assert.notEqual(result.result, "PASS");
    assert.equal(result.backupVerified, false);
    assert.equal(result.cleanup, "CLEANED");
    assert.equal(result.recoveryApprovalSha256, null);
  });
});
test("M4 gate requires old and new consumer observations before contract", async () => {
  const p = expandContractPlan("sqlite", version);
  assert.ok(compileRelationalPlan(p).m4.expandContract);
  const missing = structuredClone(p);
  missing.m4.checkpoints.at(-1).checks.pop();
  assert.throws(
    () => compileRelationalPlan(missing),
    /M4_CONTRACT_GATE_BLOCKED/,
  );
  await withPlan(p, async (root) => {
    const result = await run(root);
    assert.equal(result.result, "PASS", JSON.stringify(result));
    assert.equal(result.checkTrace.find((c) => c.id === "legacy").actual, 0);
    assert.equal(result.checkTrace.find((c) => c.id === "modern").actual, 0);
  });
});
test("M4 rejects implicit retries, duplicate checkpoints and unbound compensation", async () => {
  const p = plan();
  const invalid = structuredClone(p);
  invalid.up[2].value = "USD";
  assert.equal(invalid.up[1].value, "ARS");
  assert.equal(p.up[2].value, "ARS");
  assert.throws(
    () => compileRelationalPlan(invalid),
    /M4_IDEMPOTENCE_NOT_EXPLICIT/,
  );
  const duplicate = structuredClone(p);
  duplicate.m4.checkpoints.push(duplicate.m4.checkpoints[0]);
  assert.throws(
    () => compileRelationalPlan(duplicate),
    /M4_DUPLICATE_CHECKPOINT/,
  );
  p.m4.compensation = {
    runId: "a".repeat(32),
    sourceSha256: "a".repeat(64),
    planSha256: "b".repeat(64),
    evidenceSha256: "c".repeat(64),
    stage: "up",
    schemaSha256: "d".repeat(64),
    dataSha256: "e".repeat(64),
  };
  await withPlan(p, async (root) => {
    let approvals = 0;
    await assert.rejects(
      run(root, async () => {
        approvals++;
        return true;
      }),
    );
    assert.equal(approvals, 0);
  });
});

for (const fault of backupFaults)
  test("M4 SQLite native negative restore: " + fault.kind, async () => {
    const p = plan();
    p.m4.backupFault = fault;
    await withPlan(p, async (root) => {
      const result = await run(root);
      assert.equal(result.result, "FAIL", JSON.stringify(result));
      assert.equal(result.backupVerified, false);
      assert.equal(result.cleanup, "CLEANED");
      assert.equal(result.evidencePersisted, true);
      assert.equal(
        (await reviewRelationalJournal(root, result.runId)).resumeAllowed,
        false,
      );
    });
  });
test("M4 SQLite cancellation after durable checkpoint intent does not replay", async () => {
  await withPlan(plan(), async (root) => {
    const controller = new AbortController();
    const result = await rehearseRelational(
      root,
      "plan.json",
      undefined,
      async () => true,
      controller.signal,
      (event) => {
        if (event.checkpoint === "up:intent:contended") controller.abort();
      },
    );
    assert.equal(controller.signal.aborted, true);
    assert.notEqual(result.result, "PASS");
    const m5 = await reviewM5RelationalRun(root, result.runId);
    assert.equal(m5.report.executionStatus, "CANCELLED");
    assert.equal(m5.report.outcome, "CANCELLED");
    assert.equal(result.backupVerified, false);
    assert.equal(result.cleanup, "CLEANED");
    assert.equal(
      (await reviewRelationalJournal(root, result.runId)).resumeAllowed,
      false,
    );
  });
});

test("M4 SQLite failed down preserves durable up and explicit compensation is independent", async () => {
  const original = plan();
  original.down = [
    {
      kind: "update-equal",
      table: "orders",
      column: "amount",
      value: 99,
      whereColumn: "id",
      whereValue: 1,
    },
  ];
  await withPlan(original, async (root) => {
    const failed = await run(root);
    assert.equal(failed.result, "FAIL", JSON.stringify(failed));
    assert.equal(failed.stages.at(-1).stage, "down");
    assert.equal(failed.stages.at(-1).rollbackVerified, true);
    const predecessor = await readRelationalEvidence(root, failed.runId);
    const last = predecessor.evidence.stages.at(-1);
    const compensation = plan();
    compensation.setup.push(...compensation.up.slice(0, 2));
    compensation.up = [
      {
        kind: "update-equal",
        table: "orders",
        column: "amount",
        value: 20,
        whereColumn: "id",
        whereValue: 1,
      },
    ];
    compensation.down = [];
    compensation.forward = [];
    compensation.beforeChecks = [projection("prior", baseFields, [[1, 10]])];
    compensation.afterChecks = [projection("corrected", baseFields, [[1, 20]])];
    compensation.m4.checkpoints = [
      {
        id: "pre",
        stage: "up",
        after: 0,
        checks: [{ id: "count", kind: "count", table: "orders", expected: 1 }],
      },
    ];
    delete compensation.m4.idempotence;
    compensation.m4.compensation = {
      runId: failed.runId,
      sourceSha256: predecessor.evidence.sourceSha256,
      planSha256: predecessor.evidence.planSha256,
      evidenceSha256: predecessor.sha256,
      stage: "down",
      schemaSha256: last.schemaSha256,
      dataSha256: last.dataSha256,
    };
    await writeFile(join(root, "plan.json"), JSON.stringify(compensation));
    const fixed = await run(root);
    assert.equal(fixed.result, "PASS", JSON.stringify(fixed));
    assert.notEqual(fixed.runId, failed.runId);
    assert.equal(fixed.cleanup, "CLEANED");
  });
});

test("M4 SQLite cancels the native competing connection during its bounded wait", async () => {
  const p = plan();
  p.m4.checkpoints[0].checks[1].timeoutMs = 1000;
  await withPlan(p, async (root) => {
    const controller = new AbortController();
    let entered = false;
    const result = await rehearseRelational(
      root,
      "plan.json",
      undefined,
      async () => true,
      controller.signal,
      (event) => {
        if (event.checkpoint === "lock:waiting:contended") {
          entered = true;
          setTimeout(() => controller.abort(), 100);
        }
      },
    );
    assert.equal(entered, true);
    assert.equal(controller.signal.aborted, true);
    assert.notEqual(result.result, "PASS");
    assert.equal(result.cleanup, "CLEANED");
  });
});
test("M4 SQLite loses a DML acknowledgement at an explicit synthetic timeout", async () => {
  const p = plan();
  p.m4.executionFault = { stage: "up", ordinal: 2, mode: "timeout" };
  await withPlan(p, async (root) => {
    const result = await run(root);
    assert.equal(result.result, "INCONCLUSIVE", JSON.stringify(result));
    const journal = await reviewRelationalJournal(root, result.runId);
    assert.equal(journal.failures.TIMEOUT, 1);
    assert.equal(journal.resumeAllowed, false);
    assert.equal(result.cleanup, "CLEANED");
    assert.equal(result.backupVerified, false);
  });
});

test("M4 SQLite rejects a destructive down that loses a baseline row", async () => {
  const p = plan();
  p.down = [
    { kind: "delete-equal", table: "orders", column: "id", value: 1 },
    { kind: "drop-column", table: "orders", column: "currency" },
  ];
  await withPlan(p, async (root) => {
    const result = await run(root);
    assert.equal(result.result, "FAIL", JSON.stringify(result));
    assert.equal(result.stages.at(-1).stage, "down");
    assert.equal(result.stages.at(-1).rollbackVerified, true);
    assert.equal(result.backupVerified, false);
    assert.equal(result.cleanup, "CLEANED");
    assert.equal(
      (await reviewRelationalJournal(root, result.runId)).resumeAllowed,
      false,
    );
  });
});
