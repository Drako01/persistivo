// Only called by explicitly authorized synthetic native qualification runners.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, realpath, writeFile, readFile, readdir } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { reviewM9Journal } from "../../dist/packages/adapters/src/m9-journal.js";
import { recoverM9Owned } from "../../dist/packages/adapters/src/m9-recovery.js";
import { reviewM9JournalWithRecovery } from "../../dist/packages/adapters/src/m9-journal-review.js";

const self = fileURLToPath(import.meta.url);
const marker = "crash-run.json";
const approval = {
  mongodb: "--approve-owned-synthetic",
  sqlserver: "--accept-developer-license-and-approve-synthetic",
};

function validate(engine, digest, flag) {
  assert.ok(Object.hasOwn(approval, engine));
  assert.match(digest, /^sha256:[a-f0-9]{64}$/);
  assert.equal(flag, approval[engine]);
  assert.equal(process.platform, "linux");
}

async function child(engine, root, digest, flag) {
  validate(engine, digest, flag);
  assert.equal(root, await realpath(root));
  const plan = JSON.parse(await readFile(join(root, "safe.json"), "utf8"));
  assert.equal(plan.variant, "safe");
  const rehearse = engine === "mongodb"
    ? (await import("../../dist/packages/adapters/src/m9-mongo-runtime.js")).rehearseMongoFixture
    : (await import("../../dist/packages/adapters/src/m9-sqlserver-runtime.js")).rehearseSqlServerFixture;
  let runId;
  await rehearse(root, "safe.json", digest, async review => {
    assert.equal(review.details.engine, engine);
    assert.match(review.details.runId, /^[a-f0-9]{32}$/);
    assert.match(review.digest, /^[a-f0-9]{64}$/);
    assert.ok(review.expiresAt > Date.now());
    if (review.phase === "provision") {
      assert.equal(review.details.imageDigest, digest);
      assert.equal(review.details.network, "none");
      assert.equal(review.details.syntheticOnly, true);
      if (engine === "sqlserver") {
        assert.equal(review.details.license, "developer-nonproduction");
        assert.equal(review.details.acceptDeveloperLicense, true);
      }
      runId = review.details.runId;
      writeFileSync(join(root, marker), JSON.stringify({ runId }), { flag: "wx", mode: 0o600, flush: true });
    } else {
      assert.equal(review.details.runId, runId);
      assert.match(review.details.targetSha256, /^[a-f0-9]{64}$/);
      assert.deepEqual(review.details.phases, ["setup", "up", "down", "forward"]);
    }
    return true;
  }, undefined, event => {
    if (event.checkpoint === "statement-observed:up") {
      // Deliberate abrupt termination of this test child, not a Docker kill
      // or graceful cancellation. The first observed mutation is durable.
      process.kill(process.pid, "SIGKILL");
    }
  });
  throw Error("M9_CRASH_CHECKPOINT_NOT_REACHED");
}

export async function testM9CrashRecovery(engine, plan, digest, flag) {
  validate(engine, digest, flag);
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-m9-crash-")));
  console.log("M9_CRASH_EVIDENCE_DIR=" + root);
  await writeFile(join(root, "safe.json"), JSON.stringify(plan), { flag: "wx", mode: 0o600 });
  const result = await new Promise((resolveExit, reject) => {
    const subprocess = spawn(process.execPath, [self, "--child", engine, root, digest, flag], {
      stdio: ["ignore", "inherit", "inherit"],
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      subprocess.kill("SIGKILL");
    }, 240000);
    subprocess.once("error", error => { clearTimeout(timer); reject(error); });
    subprocess.once("close", (code, signal) => {
      clearTimeout(timer);
      resolveExit({ code, signal, timedOut });
    });
  });
  // A failed run is not retried or cleaned by scanning unrelated containers.
  // Only the child-provided run ID and the product's private ownership receipt
  // may authorize recovery; leave unknown targets for explicit investigation.
  const record = JSON.parse(await readFile(join(root, marker), "utf8"));
  assert.match(record.runId, /^[a-f0-9]{32}$/);
  const runId = record.runId;
  const before = await reviewM9Journal(root, engine, runId, "safe.json");
  const plannedCrash = !result.timedOut && result.code === null && result.signal === "SIGKILL" &&
    !before.complete && before.cleanup === "UNKNOWN" && before.planBound &&
    before.trace.some(event => event.phase === "statement-observed" && event.stage === "up") &&
    !before.trace.some(event => event.stage === "down");
  if (before.targetSha256 && before.cleanup !== "CLEANED") {
    let approvals = 0;
    const recovered = await recoverM9Owned(root, engine, "safe.json", runId, async review => {
      approvals++;
      assert.equal(review.phase, "execute");
      assert.equal(review.details.action, "remove-exact-owned-container-no-volumes");
      assert.equal(review.details.runId, runId);
      assert.equal(review.details.engine, engine);
      assert.equal(review.details.targetSha256, before.targetSha256);
      assert.equal(review.details.chainSha256, before.chainSha256);
      assert.equal(review.details.planSha256, before.planSha256);
      assert.match(review.details.receiptSha256, /^[a-f0-9]{64}$/);
      assert.match(review.digest, /^[a-f0-9]{64}$/);
      assert.ok(review.expiresAt > Date.now());
      return true;
    });
    assert.equal(approvals, 1);
    assert.equal(recovered.residualUnknown, false);
    assert.equal(recovered.resumeAuthorized, false);
    const after = await reviewM9JournalWithRecovery(root, engine, runId, "safe.json");
    assert.equal(after.chainSha256, before.chainSha256);
    assert.equal(after.claimedResult, before.claimedResult);
    assert.equal(after.cleanupReviewStatus, "BOUND");
    assert.equal(after.recoveryObservation, "DECLARED_ABSENT");
    assert.equal(after.release, "INCONCLUSIVE");
    assert.equal(after.cleanupAuthorized, false);
    assert.equal(after.resumeAuthorized, false);
    assert.ok(after.cleanupAttempts.some(attempt => attempt.completed && !attempt.uncertain));
    await assert.rejects(recoverM9Owned(root, engine, "safe.json", runId,
      async () => { assert.fail("absent target cannot be approved again"); }),
      /M9_RECOVERY_NO_OBSERVED_TARGET/);
  } else {
    throw Error("M9_CRASH_TARGET_NOT_RECOVERABLE");
  }
  assert.ok(plannedCrash, "native child must die after the first observed up mutation");
  assert.ok((await readdir(root)).includes(marker));
  console.log(engine === "mongodb" ? "M9_MONGO_CRASH_RECOVERY=PASS" : "M9_SQLSERVER_CRASH_RECOVERY=PASS");
}

if (process.argv[1] && resolve(process.argv[1]) === self) {
  const [mode, engine, root, digest, flag, ...extra] = process.argv.slice(2);
  if (mode !== "--child" || extra.length) throw Error("M9_CRASH_CHILD_ONLY");
  await child(engine, root, digest, flag);
}
