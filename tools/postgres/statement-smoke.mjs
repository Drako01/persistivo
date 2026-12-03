import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  createStatementJournal,
  readStatementJournal,
} from "../../dist/packages/adapters/src/statement-store.js";
import { qualifyStatements } from "../../dist/packages/adapters/src/statement-qualification.js";
import { statementProgram } from "../../dist/packages/adapters/src/statement-program.js";
import { openStatementSession } from "./statement-session.mjs";
export async function runStatementSmoke({ bin, env, socket, root }) {
  const snapshot = async (sql) =>
    execFileSync(
      bin + "/psql",
      [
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
        "-c",
        sql,
      ],
      {
        env,
        encoding: "utf8",
        timeout: 20000,
        maxBuffer: 16384,
        stdio: ["ignore", "pipe", "pipe"],
      },
    ).trim();
  const j = await createStatementJournal(root);
  const r = await qualifyStatements(
    {
      open: async () => openStatementSession({ bin, env, socket }),
      snapshot,
      cancelled: () => false,
    },
    j.append,
  );
  assert.equal(r.result, "PASS", JSON.stringify(r));
  assert.equal(r.journalPersisted, true);
  assert.equal(r.sessionClosed, true);
  const review = await readStatementJournal(root, j.runId),
    program = statementProgram();
  assert.equal(review.claimedResult, "PASS");
  assert.equal(review.completed, program.steps.length);
  assert.equal(review.entries, program.steps.length * 2);
  assert.equal(review.expectedErrors, 1);
  assert.equal(review.snapshots, 7);
  assert.equal(review.resumeAuthorized, false);
  assert.equal(r.userMigrationsExecuted, false);
  assert.equal(
    await snapshot(
      "SET ROLE persistivo_typed_role; SELECT count(*),sum(amount) FROM persistivo_typed.orders;",
    ),
    "4|100",
  );
  const interrupted = openStatementSession({ bin, env, socket });
  try {
    assert.deepEqual(await interrupted.execute("BEGIN"), { kind: "success" });
    assert.deepEqual(
      await interrupted.execute("SET LOCAL ROLE persistivo_typed_role"),
      { kind: "success" },
    );
    assert.deepEqual(
      await interrupted.execute(
        "ALTER TABLE persistivo_typed.orders ADD COLUMN reference text",
      ),
      { kind: "success" },
    );
  } finally {
    assert.equal(await interrupted.close(), true);
  }
  assert.equal(
    await snapshot(
      "SELECT count(*) FROM information_schema.columns WHERE table_schema='persistivo_typed' AND table_name='orders' AND column_name='reference';",
    ),
    "0",
  );
  console.log("PASS real disconnect rollback of uncommitted DDL");
  console.log(
    "PASS real per-statement PostgreSQL journal: steps=" +
      review.completed +
      ", records=" +
      review.entries +
      ", expected SQLSTATE 23502, snapshots=7, committed/rolled back groups and final fixture equivalent; private cluster only.",
  );
}
