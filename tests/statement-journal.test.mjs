import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  rm,
  readdir,
  readFile,
  writeFile,
  unlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { statementProgram } from "../dist/packages/adapters/src/statement-program.js";
import {
  createStatementJournal,
  readStatementJournal,
} from "../dist/packages/adapters/src/statement-store.js";
import { qualifyStatements } from "../dist/packages/adapters/src/statement-qualification.js";
import {
  parseStatementEvent,
  inspectStatementJournal,
  parseStatementPlan,
} from "../dist/packages/core/src/statement-journal.js";
import { expectedSnapshot } from "../dist/packages/adapters/src/typed-migration-observation.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const plan = statementProgram();
const h = "a".repeat(64);
const intent = (s) => ({
  phase: "intent",
  ordinal: s.ordinal,
  statementSha256: s.sha256,
  result: null,
  sqlState: null,
  observationSha256: null,
});
async function root(fn) {
  const d = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-statements-")),
  );
  try {
    await fn(d);
  } finally {
    await rm(d, { recursive: true, force: true });
  }
}
function fake(options = {}) {
  let i = 0,
    opened = 0,
    closed = 0,
    calls = 0;
  const events = [];
  const next = (kind) => {
    const s = plan.steps[i++];
    assert.ok(s);
    if (kind === "execute") assert.ok(s.sql && !s.snapshot);
    else assert.equal(s.spec.kind, kind);
    return s;
  };
  return {
    events,
    get calls() {
      return calls;
    },
    get opened() {
      return opened;
    },
    get closed() {
      return closed;
    },
    cancelled: () => options.cancelAt === i,
    open: async () => {
      opened++;
      return {
        execute: async (sql) => {
          const s = next("execute");
          assert.equal(sql, s.sql);
          calls++;
          if (options.unknownAt === i) return { kind: "unknown" };
          return s.spec.expected === "EXPECTED_ERROR"
            ? {
                kind: "sql-error",
                sqlState: options.wrongError ? "55P03" : "23502",
              }
            : { kind: "success" };
        },
        close: async () => {
          closed++;
          if (plan.steps[i]?.spec.kind === "disconnect") next("disconnect");
          return !options.badClose;
        },
      };
    },
    snapshot: async (sql) => {
      const s = next("snapshot");
      assert.equal(sql, s.sql);
      return options.badSnapshot
        ? "{}"
        : JSON.stringify(expectedSnapshot(s.snapshot));
    },
  };
}
test("fixed program includes seven snapshots, one expected error and separate mutating statements", () => {
  assert.equal(plan.steps.filter((s) => s.snapshot).length, 7);
  assert.equal(
    plan.specs.filter((s) => s.expected === "EXPECTED_ERROR").length,
    1,
  );
  assert.ok(
    plan.steps
      .filter((s) => s.sql && !s.snapshot)
      .every((s) => !s.sql.includes(";")),
  );
  assert.equal(plan.specs.filter((s) => s.kind === "commit").length, 3);
  assert.equal(plan.specs.filter((s) => s.kind === "rollback").length, 2);
  assert.deepEqual(statementProgram(), plan);
});
test("statement journal records every fixed operation and exact snapshots with no SQL or rows", async () =>
  root(async (d) => {
    const j = await createStatementJournal(d),
      m = fake(),
      r = await qualifyStatements(m, j.append);
    assert.equal(r.result, "PASS");
    assert.equal(r.completed, plan.steps.length);
    assert.equal(m.opened, 7);
    assert.equal(m.closed, 7);
    const review = await readStatementJournal(d, j.runId);
    assert.equal(review.claimedResult, "PASS");
    assert.equal(review.entries, plan.steps.length * 2);
    assert.equal(review.snapshots, 7);
    assert.equal(review.expectedErrors, 1);
    assert.equal(review.executable, false);
    for (const file of await readdir(d))
      assert.doesNotMatch(
        await readFile(join(d, file), "utf8"),
        /CREATE TABLE|persistivo_typed_role|synthetic|ALTER TABLE/,
      );
    const cli = await dispatch(["statement-review", d, j.runId]);
    assert.equal(cli.code, 4);
    assert.equal(JSON.parse(cli.stdout).claimedResult, "PASS");
  }));
for (const [options, outcome] of [
  [{ unknownAt: 2 }, "INCONCLUSIVE"],
  [{ wrongError: true }, "FAIL"],
  [{ badSnapshot: true }, "INCONCLUSIVE"],
  [{ badClose: true }, "INCONCLUSIVE"],
  [{ cancelAt: 2 }, "BLOCKED"],
])
  test("qualification stops on " + JSON.stringify(options), async () =>
    root(async (d) => {
      const j = await createStatementJournal(d),
        m = fake(options),
        r = await qualifyStatements(m, j.append);
      assert.equal(r.result, outcome);
      assert.ok(r.completed < plan.steps.length);
      assert.ok(
        m.calls < plan.steps.filter((s) => s.sql && !s.snapshot).length,
      );
      const review = await readStatementJournal(d, j.runId);
      assert.notEqual(review.claimedResult, "PASS");
      assert.equal(review.resumeAuthorized, false);
    }),
  );
test("failed intent persistence prevents any SQL; failed observation prevents next mutation", async () => {
  for (const [phase, calls] of [
    ["intent", 0],
    ["observed", 1],
  ]) {
    const m = fake(),
      r = await qualifyStatements(m, async (e) => {
        if (e.phase === phase) throw Error("disk");
      });
    assert.equal(r.journalPersisted, false);
    assert.equal(r.result, "INCONCLUSIVE");
    assert.equal(m.calls, calls);
  }
});
test("strict journal rejects forged observation, unknown keys, wrong SQLSTATE and duplicate sequence", async () =>
  root(async (d) => {
    const j = await createStatementJournal(d),
      s = plan.specs[0];
    await j.append(intent(s));
    const r = await readStatementJournal(d, j.runId);
    assert.equal(r.pending, true);
    assert.equal(r.interrupted, true);
    await assert.rejects(j.append(intent(s)));
    await assert.rejects(
      j.append({ ...intent(s), phase: "observed", result: "OK" }),
    );
    for (const bad of [
      { ...intent(s), sql: "CANARY" },
      {
        ...intent(s),
        phase: "observed",
        result: "EXPECTED_ERROR",
        sqlState: "55P03",
      },
      {
        ...intent(s),
        phase: "observed",
        result: "OK",
        observationSha256: "invalid",
      },
    ])
      assert.throws(() => parseStatementEvent(bad));
    assert.throws(() => parseStatementPlan([{ ...s, ordinal: 2 }]));
    assert.throws(() =>
      inspectStatementJournal(plan.specs, plan.planSha256, []),
    );
  }));
test("hash chain detects changed previous bytes and sequence gaps", async () =>
  root(async (d) => {
    const j = await createStatementJournal(d);
    await j.append(intent(plan.specs[0]));
    await j.append({
      ...intent(plan.specs[0]),
      phase: "observed",
      result: "OK",
    });
    await j.append(intent(plan.specs[1]));
    const names = (await readdir(d)).sort(),
      p = join(d, names[0]),
      raw = await readFile(p, "utf8");
    await writeFile(p, raw + " ");
    await assert.rejects(readStatementJournal(d, j.runId));
    await writeFile(p, raw);
    await unlink(join(d, names[1]));
    await assert.rejects(readStatementJournal(d, j.runId));
  }));
