import assert from "node:assert/strict";
import {
  createTypedExecutionJournal,
  readTypedExecutionJournal,
} from "../../dist/packages/adapters/src/typed-execution-store.js";
import {
  qualifyTypedFixture,
  typedProgramSha256,
} from "../../dist/packages/adapters/src/typed-migration-qualification.js";
import { execFile, execFileSync } from "node:child_process";
// The caller owns the cluster and provides its private Unix socket, never a DSN.
export async function runTypedSmoke({ bin, env, socket, root }) {
  const args = [
    "-h",
    socket,
    "-p",
    "55432",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-w",
    "-X",
    "-q",
    "-A",
    "-t",
    "-v",
    "ON_ERROR_STOP=1",
    "-v",
    "VERBOSITY=verbose",
  ];
  const psql = bin + "/psql";
  const query = async (sql) =>
    execFileSync(psql, [...args, "-c", sql], {
      env,
      encoding: "utf8",
      timeout: 20000,
      maxBuffer: 65536,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const execute = async (sql) => {
    try {
      await query(sql);
      return { kind: "success" };
    } catch (e) {
      if (![1, 3].includes(e.status) || e.signal || !e.stderr)
        return { kind: "unknown" };
      const m = /ERROR:\s+([0-9A-Z]{5}):/.exec(String(e.stderr));
      return m ? { kind: "sql-error", sqlState: m[1] } : { kind: "unknown" };
    }
  };
  const j = await createTypedExecutionJournal(root, {
    programSha256: typedProgramSha256(),
    parentRunId: null,
    configSha256: null,
    targetSha256: null,
    executionSha256: null,
  });
  const r = await qualifyTypedFixture({ query, execute }, j.append);
  assert.equal(r.result, "PASS", JSON.stringify(r));
  const review = await readTypedExecutionJournal(root, j.runId);
  assert.equal(review.completed, 6);
  assert.equal(review.claimedResult, "PASS");
  assert.equal(review.parent, "NOT_APPLICABLE");
  assert.equal(r.journalPersisted, true);
  assert.equal(r.checks.length, 6);
  assert.ok(r.checks.every((c) => c.result === "PASS"));
  assert.equal(r.checks[0].outcome, "EXPECTED_FAILURE");
  assert.equal(r.checks[0].beforeSha256, r.checks[0].afterSha256);
  assert.equal(r.checks[2].beforeSha256, r.checks[2].afterSha256);
  assert.equal(r.checks[4].beforeSha256, r.checks[4].afterSha256);
  assert.equal(r.checks[0].beforeSha256, r.checks[5].afterSha256);
  // Real competing connection: fixed fixture only, acquire row lock then prove bounded lock timeout.
  const lock = execFile(
    psql,
    [
      ...args,
      "-c",
      "BEGIN; SET LOCAL ROLE persistivo_typed_role; SELECT id FROM persistivo_typed.orders WHERE id=1 FOR UPDATE; SELECT pg_sleep(5); ROLLBACK;",
    ],
    { env, timeout: 10000, maxBuffer: 65536 },
    () => {},
  );
  const exit = new Promise((resolve) => lock.once("close", resolve));
  try {
    let acquired = false;
    for (let i = 0; i < 40; i++) {
      const seen = await query(
        "SELECT count(*) FROM pg_locks WHERE relation='persistivo_typed.orders'::regclass AND mode='RowShareLock' AND granted;",
      );
      if (seen === "1") {
        acquired = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(acquired, true, "fixture lock acquired");
    const start = Date.now();
    const observed = await execute(
      "BEGIN; SET LOCAL ROLE persistivo_typed_role; SET LOCAL lock_timeout='250ms'; UPDATE persistivo_typed.orders SET amount=amount WHERE id=1; COMMIT;",
    );
    assert.deepEqual(observed, { kind: "sql-error", sqlState: "55P03" });
    assert.ok(Date.now() - start < 4000, "bounded lock timeout");
  } finally {
    await exit;
  }
  assert.equal(
    await query(
      "SET ROLE persistivo_typed_role; SELECT count(*),sum(amount) FROM persistivo_typed.orders;",
    ),
    "4|100",
  );
  console.log(
    "PASS typed migration groups=6, expected SQLSTATE 23502, rollback snapshot equivalence, committed schema recovery, real lock timeout SQLSTATE 55P03; Docker NOT RUN",
  );
}
