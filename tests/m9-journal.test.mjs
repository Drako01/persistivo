import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewM9Journal } from "../dist/packages/adapters/src/m9-journal.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";

const d = (c) => c.repeat(64),
  runId = "a".repeat(32),
  hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
test("M9 journal chain records incomplete statements without granting cleanup authority", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m9-journal-")),
  );
  try {
    let previous = null;
    const events = [
      {
        phase: "review",
        sourceSha256: d("b"),
        version: "8.0.0",
        imageDigest: "sha256:" + d("c"),
      },
      { phase: "provision-approved", approvalSha256: d("d") },
      { phase: "create-intent", imageSha256: d("e") },
      { phase: "created", targetSha256: d("f") },
      { phase: "execute-approved", approvalSha256: d("d") },
      { phase: "bootstrap-intent" },
      {
        phase: "bootstrap-observed",
        roleVerified: true,
        versionVerified: true,
      },
      {
        phase: "statement-intent",
        stage: "setup",
        ordinal: 1,
        statementSha256: d("1"),
      },
    ];
    for (const [i, event] of events.entries()) {
      const entry = {
        schemaVersion: 1,
        kind: "mongodb-owned-checkpoint",
        runId,
        seq: i + 1,
        previousSha256: previous,
        planSha256: d("2"),
        at: new Date(1760000000000 + i).toISOString(),
        event,
      };
      const bytes = JSON.stringify(entry) + "\n";
      await writeFile(
        join(
          root,
          "m9-mongo-" + runId + "-" + String(i + 1).padStart(3, "0") + ".json",
        ),
        bytes,
      );
      previous = hash(bytes);
    }
    const r = await reviewM9Journal(root, "mongodb", runId);
    assert.equal(r.complete, false);
    assert.equal(r.intents, 1);
    assert.equal(r.observed, 0);
    assert.equal(r.release, "INCONCLUSIVE");
    assert.equal(r.executable, false);
    assert.equal(
      JSON.parse(
        (await dispatch(["m9-journal", root, "mongodb", runId])).stdout,
      ).chainSha256,
      previous,
    );
    await writeFile(
      join(root, "m9-mongo-" + runId + "-009.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "mongodb-owned-checkpoint",
        runId,
        seq: 9,
        previousSha256: previous,
        planSha256: d("2"),
        at: new Date(1760000000009).toISOString(),
        event: {
          phase: "terminal",
          result: "PASS",
          cleanup: "CLEANED",
          cancelled: false,
        },
      }),
    );
    await assert.rejects(() => reviewM9Journal(root, "mongodb", runId));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("M9 journal rejects forged early PASS and skipped approval", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m9-journal-")),
  );
  const review = {
    phase: "review",
    sourceSha256: d("b"),
    version: "8.0.0",
    imageDigest: "sha256:" + d("c"),
  };
  const entry = (seq, previousSha256, event) =>
    JSON.stringify({
      schemaVersion: 1,
      kind: "mongodb-owned-checkpoint",
      runId,
      seq,
      previousSha256,
      planSha256: d("2"),
      at: new Date(1760000000000 + seq).toISOString(),
      event,
    });
  const path = (seq) =>
    join(
      root,
      "m9-mongo-" + runId + "-" + String(seq).padStart(3, "0") + ".json",
    );
  try {
    const first = entry(1, null, review);
    await writeFile(path(1), first);
    await writeFile(
      path(2),
      entry(2, hash(first), { phase: "create-intent", imageSha256: d("e") }),
    );
    await assert.rejects(
      () => reviewM9Journal(root, "mongodb", runId),
      /PRELUDE/,
    );
    await writeFile(
      path(2),
      entry(2, hash(first), {
        phase: "terminal",
        result: "PASS",
        cleanup: "CLEANED",
        cancelled: false,
      }),
    );
    await assert.rejects(
      () => reviewM9Journal(root, "mongodb", runId),
      /TERMINAL/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("M9 bound journal rejects a forged command even with a valid chain", async () => {
  const { compileMongoFixturePlan } = await import(
    "../dist/packages/core/src/mongodb-plan.js"
  );
  const { mongoRuntimePolicy } = await import(
    "../dist/packages/core/src/mongodb-runtime-policy.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m9-bound-")),
  );
  try {
    const plan = {
      schemaVersion: 1,
      kind: "mongodb-synthetic-plan",
      version: "8.0.0",
      seed: 42,
      rows: 8,
      variant: "safe",
    };
    const bytes = JSON.stringify(plan),
      sourceSha256 = hash(bytes),
      imageDigest = "sha256:" + d("c");
    await writeFile(join(root, "plan.json"), bytes);
    const compiled = compileMongoFixturePlan(plan),
      policy = mongoRuntimePolicy(plan.version, imageDigest);
    const planSha256 = hash(JSON.stringify({ sourceSha256, compiled, policy }));
    const events = [
      { phase: "review", sourceSha256, version: plan.version, imageDigest },
      { phase: "provision-approved", approvalSha256: d("d") },
      { phase: "create-intent", imageSha256: d("e") },
      { phase: "created", targetSha256: d("f") },
      { phase: "execute-approved", approvalSha256: d("d") },
      { phase: "bootstrap-intent" },
      {
        phase: "bootstrap-observed",
        roleVerified: true,
        versionVerified: true,
      },
      {
        phase: "statement-intent",
        stage: "setup",
        ordinal: 1,
        statementSha256: hash(JSON.stringify(compiled.setup[0])),
      },
    ];
    const write = async () => {
      let previous = null;
      for (const [i, event] of events.entries()) {
        const entry = JSON.stringify({
          schemaVersion: 1,
          kind: "mongodb-owned-checkpoint",
          runId,
          seq: i + 1,
          previousSha256: previous,
          planSha256,
          at: new Date(1760000000000 + i).toISOString(),
          event,
        });
        await writeFile(
          join(
            root,
            "m9-mongo-" +
              runId +
              "-" +
              String(i + 1).padStart(3, "0") +
              ".json",
          ),
          entry,
        );
        previous = hash(entry);
      }
    };
    await write();
    assert.equal(
      (await reviewM9Journal(root, "mongodb", runId, "plan.json")).planBound,
      true,
    );
    events.at(-1).statementSha256 = d("1");
    await write();
    assert.equal(
      (await reviewM9Journal(root, "mongodb", runId)).planBound,
      false,
    );
    await assert.rejects(
      () => reviewM9Journal(root, "mongodb", runId, "plan.json"),
      /M9_JOURNAL_STATEMENT_BINDING/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("M9 terminal evidence refuses unknown diagnostics and contradictory cleanup", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m9-terminal-")),
  );
  const entry = (seq, previousSha256, event) =>
    JSON.stringify({
      schemaVersion: 1,
      kind: "mongodb-owned-checkpoint",
      runId,
      seq,
      previousSha256,
      planSha256: d("2"),
      at: new Date(1760000000000 + seq).toISOString(),
      event,
    });
  const path = (seq) =>
    join(
      root,
      "m9-mongo-" + runId + "-" + String(seq).padStart(3, "0") + ".json",
    );
  try {
    const first = entry(1, null, {
      phase: "review",
      sourceSha256: d("b"),
      version: "8.0.0",
      imageDigest: "sha256:" + d("c"),
    });
    await writeFile(path(1), first);
    const terminal = {
      phase: "terminal",
      result: "BLOCKED",
      cleanup: "NOT_REQUIRED",
      cancelled: false,
      reason: "APPROVAL_DENIED",
    };
    await writeFile(path(2), entry(2, hash(first), terminal));
    assert.equal(
      (await reviewM9Journal(root, "mongodb", runId)).reason,
      "APPROVAL_DENIED",
    );
    await writeFile(
      path(2),
      entry(2, hash(first), { ...terminal, reason: "PRIVATE_CANARY" }),
    );
    await assert.rejects(
      () => reviewM9Journal(root, "mongodb", runId),
      /M9_EVENT_REASON/,
    );
    await writeFile(
      path(2),
      entry(2, hash(first), { ...terminal, cleanup: "CLEANED" }),
    );
    await assert.rejects(
      () => reviewM9Journal(root, "mongodb", runId),
      /M9_JOURNAL_CLEANUP_BINDING/,
    );
    const { relationalFailure } = await import(
      "../dist/packages/core/src/relational-failure.js"
    );
    assert.equal(relationalFailure(Error("M9_SOURCE_PIN_IP")), "TLS");
    assert.equal(relationalFailure(Error("M9_SOURCE_CLIENT_CHANGED")), "STALE");
    assert.equal(relationalFailure(Error("PRIVATE_CANARY")), "BLOCKED");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("persisted progress is redacted, immutable, and observation-only", async () => {
  const { notifyM9Progress } = await import(
    "../dist/packages/adapters/src/m9-progress.js"
  );
  const { parseRuntimeProgress } = await import(
    "../dist/packages/ui/src/product-controls.js"
  );
  let actual;
  notifyM9Progress(
    (v) => {
      actual = v;
      throw Error("listener");
    },
    { phase: "statement-observed", stage: "up", secret: "canary" },
    8,
  );
  assert.deepEqual(actual, {
    phase: "running",
    checkpoint: "statement-observed:up",
    records: 8,
  });
  assert.equal(Object.isFrozen(actual), true);
  assert.deepEqual(parseRuntimeProgress(actual), actual);
  assert.doesNotMatch(JSON.stringify(actual), /canary/);
});

test("M9 progress rejects arbitrary labels and unbounded counts", async () => {
  const { notifyM9Progress } = await import(
    "../dist/packages/adapters/src/m9-progress.js"
  );
  const seen = [];
  notifyM9Progress((v) => seen.push(v), { phase: "secret-canary" }, 1);
  notifyM9Progress(
    (v) => seen.push(v),
    { phase: "statement-intent", stage: "secret-canary" },
    1,
  );
  notifyM9Progress((v) => seen.push(v), { phase: "created" }, 129);
  notifyM9Progress((v) => seen.push(v), { phase: "terminal" }, 2);
  assert.deepEqual(seen, [
    { phase: "cleanup", checkpoint: "terminal", records: 2 },
  ]);
});

test("M9 bounded history keeps corrupt and incomplete runs visible without granting authority", async () => {
  const { reviewM9History } = await import(
    "../dist/packages/adapters/src/m9-history.js"
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m9-history-")),
  );
  try {
    for (let i = 1; i <= 21; i++) {
      const id = i.toString(16).padStart(32, "0");
      const entry = {
        schemaVersion: 1,
        kind: "mongodb-owned-checkpoint",
        runId: id,
        seq: 1,
        previousSha256: null,
        planSha256: d("2"),
        at: "2026-12-04T00:00:00.000Z",
        event: {
          phase: "review",
          sourceSha256: d("b"),
          version: "8.0.0",
          imageDigest: "sha256:" + d("c"),
        },
      };
      await writeFile(
        join(root, "m9-mongo-" + id + "-001.json"),
        i === 1 ? "broken private_canary" : JSON.stringify(entry),
      );
    }
    const first = await reviewM9History(root, "mongodb");
    assert.equal(first.totalRuns, 21);
    assert.equal(first.runs.length, 20);
    assert.equal(first.runs[0].status, "unreadable");
    assert.equal(first.runs[0].cleanup, "UNKNOWN");
    assert.equal(first.runs[1].status, "incomplete");
    assert.equal(first.release, "INCONCLUSIVE");
    assert.doesNotMatch(JSON.stringify(first), /private_canary/);
    const second = await reviewM9History(root, "mongodb", first.nextCursor);
    assert.equal(second.runs.length, 1);
    assert.equal(second.nextCursor, null);
    assert.equal(
      JSON.parse((await dispatch(["m9-history", root, "mongodb"])).stdout)
        .totalRuns,
      21,
    );
    assert.equal((await reviewM9History(root, "sqlserver")).totalRuns, 0);
    assert.ok(
      projectProductResult("es-AR", "m9History", first).tables[0].rows.some(
        (row) => row.includes("unreadable"),
      ),
    );
    await assert.rejects(
      reviewM9History(root, "mongodb", undefined, () => false),
      /CANCELLED/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("M9 journal does not coerce arrays or objects to authorized enum values", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m9-enum-")),
  );
  const path = (seq) =>
    join(
      root,
      "m9-mongo-" + runId + "-" + String(seq).padStart(3, "0") + ".json",
    );
  const entry = (seq, previousSha256, event) =>
    JSON.stringify({
      schemaVersion: 1,
      kind: "mongodb-owned-checkpoint",
      runId,
      seq,
      previousSha256,
      planSha256: d("2"),
      at: new Date(1760000000000 + seq).toISOString(),
      event,
    });
  const review = {
    phase: "review",
    sourceSha256: d("b"),
    version: "8.0.0",
    imageDigest: "sha256:" + d("c"),
  };
  const terminal = {
    phase: "terminal",
    result: "BLOCKED",
    cleanup: "NOT_REQUIRED",
    cancelled: false,
  };
  try {
    for (const value of [["BLOCKED"], { value: "BLOCKED" }]) {
      const first = entry(1, null, review);
      await writeFile(path(1), first);
      await writeFile(
        path(2),
        entry(2, hash(first), { ...terminal, result: value }),
      );
      await assert.rejects(
        () => reviewM9Journal(root, "mongodb", runId),
        /M9_EVENT_RESULT/,
      );
      await writeFile(
        path(2),
        entry(2, hash(first), { ...terminal, cleanup: ["NOT_REQUIRED"] }),
      );
      await assert.rejects(
        () => reviewM9Journal(root, "mongodb", runId),
        /M9_EVENT_CLEANUP/,
      );
    }
    await writeFile(
      path(1),
      entry(1, null, {
        ...review,
        transfer: ["none"],
        archiveSha256: null,
        originTargetSha256: null,
      }),
    );
    await assert.rejects(
      () => reviewM9Journal(root, "mongodb", runId),
      /M9_TRANSFER_INVALID/,
    );
    await assert.rejects(
      () => reviewM9Journal(root, "mongodb", runId, undefined, () => false),
      /M9_JOURNAL_CANCELLED/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("M9 cleanup observations bind exact journal and target without altering original result", async () => {
  const { reviewM9JournalWithRecovery } = await import(
    "../dist/packages/adapters/src/m9-journal-review.js"
  );
  const { createCleanupAttempt } = await import(
    "../dist/packages/adapters/src/cleanup-attempt.js"
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m9-cleanup-review-")),
  );
  try {
    const events = [
      {
        phase: "review",
        sourceSha256: d("b"),
        version: "8.0.0",
        imageDigest: "sha256:" + d("c"),
      },
      { phase: "provision-approved", approvalSha256: d("d") },
      { phase: "create-intent", imageSha256: d("e") },
      { phase: "created", targetSha256: d("f") },
      {
        phase: "terminal",
        result: "INCONCLUSIVE",
        cleanup: "UNKNOWN",
        cancelled: true,
        reason: "INTERRUPTED",
      },
    ];
    let previous = null;
    for (const [i, event] of events.entries()) {
      const raw = JSON.stringify({
        schemaVersion: 1,
        kind: "mongodb-owned-checkpoint",
        runId,
        seq: i + 1,
        previousSha256: previous,
        planSha256: d("2"),
        at: new Date(1760000000000 + i).toISOString(),
        event,
      });
      await writeFile(
        join(
          root,
          "m9-mongo-" + runId + "-" + String(i + 1).padStart(3, "0") + ".json",
        ),
        raw,
      );
      previous = hash(raw);
    }
    const before = await reviewM9JournalWithRecovery(root, "mongodb", runId);
    assert.equal(before.cleanupReviewStatus, "NONE");
    const create = (parentChainSha256) =>
      createCleanupAttempt(root, {
        runId,
        parentChainSha256,
        approvalSha256: d("3"),
        receiptSha256: d("4"),
      });
    const wrong = await create(d("9"));
    await wrong.remove(
      "container",
      d("f"),
      async () => {},
      async () => true,
    );
    await wrong.finish("CLEANED");
    assert.equal(
      (await reviewM9JournalWithRecovery(root, "mongodb", runId))
        .recoveryObservation,
      "UNKNOWN",
    );
    const correct = await create(previous);
    await correct.remove(
      "container",
      d("f"),
      async () => {},
      async () => true,
    );
    await correct.finish("CLEANED");
    const after = await reviewM9JournalWithRecovery(root, "mongodb", runId);
    assert.equal(after.cleanupReviewStatus, "UNBOUND");
    assert.equal(after.recoveryObservation, "DECLARED_ABSENT");
    assert.equal(after.claimedResult, "INCONCLUSIVE");
    assert.equal(after.cleanup, "UNKNOWN");
    assert.equal(after.cleanupAuthorized, false);
    assert.equal(after.resumeAuthorized, false);
    assert.equal(after.chainSha256, previous);
    const cli = JSON.parse(
      (await dispatch(["m9-journal", root, "mongodb", runId])).stdout,
    );
    assert.equal(cli.recoveryObservation, "DECLARED_ABSENT");
    for (const locale of ["en", "es-AR", "pt-BR"])
      assert.ok(
        projectProductResult(locale, "m9Journal", after).metrics.some((row) =>
          row.includes("DECLARED_ABSENT"),
        ),
      );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
