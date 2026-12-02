import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  rm,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mockDocker, config, digest, id } from "./runtime-test-fixtures.mjs";
import { qualifyRuntime } from "../dist/packages/adapters/src/runtime-qualification.js";
import { createRuntimeJournal } from "../dist/packages/adapters/src/runtime-journal-store.js";
import {
  createBoundStatementJournal,
  readBoundStatementJournal,
  parseBoundStatement,
} from "../dist/packages/adapters/src/statement-binding.js";
import { createStatementJournal } from "../dist/packages/adapters/src/statement-store.js";
import { statementProgram } from "../dist/packages/adapters/src/statement-program.js";
import { expectedSnapshot } from "../dist/packages/adapters/src/typed-migration-observation.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const program = statementProgram();
async function root(fn) {
  const d = await realpath(await mkdtemp(join(tmpdir(), "persistivo-bound-")));
  try {
    await fn(d);
  } finally {
    await rm(d, { recursive: true, force: true });
  }
}
function mocks(options = {}) {
  const m = mockDocker(options.runtime),
    seen = [];
  let i = 0,
    opened = 0,
    closed = 0,
    mutations = 0;
  const run = async (args, timeout, input) => {
    if (
      args[3] === "psql" &&
      program.steps.some((s) => s.snapshot && s.sql === args.at(-1))
    ) {
      const step = program.steps[i++];
      assert.equal(step.sql, args.at(-1));
      assert.equal(args[2], id);
      assert.ok(step.snapshot);
      seen.push("snapshot");
      return options.badSnapshot
        ? "{}"
        : JSON.stringify(expectedSnapshot(step.snapshot));
    }
    return m.run(args, timeout, input);
  };
  const session = async (target) => {
    assert.equal(target, id);
    opened++;
    return {
      execute: async (sql, ms) => {
        assert.ok(ms > 0 && ms <= config.budgets.statementSeconds * 1000);
        const s = program.steps[i++];
        assert.equal(s.sql, sql);
        mutations++;
        seen.push("execute");
        if (options.unknownAt === i) return { kind: "unknown" };
        return s.spec.expected === "EXPECTED_ERROR"
          ? { kind: "sql-error", sqlState: "23502" }
          : { kind: "success" };
      },
      close: async () => {
        closed++;
        if (program.steps[i]?.spec.kind === "disconnect") i++;
        return true;
      },
    };
  };
  return {
    ...m,
    run,
    session,
    seen,
    get opened() {
      return opened;
    },
    get closed() {
      return closed;
    },
    get mutations() {
      return mutations;
    },
  };
}
async function execute(d, options = {}) {
  const j = await createRuntimeJournal(d),
    m = mocks(options);
  const report = await qualifyRuntime(
    m.run,
    config,
    digest,
    m.approve,
    m.guard,
    undefined,
    j.append,
    undefined,
    {
      parentRunId: j.runId,
      session: m.session,
      open: (b) => createBoundStatementJournal(d, b),
    },
  );
  return { m, report, j };
}
test("per-statement Docker orchestration binds exact reviewed program, target, parent chain and cleanup", async () =>
  root(async (d) => {
    const { m, report } = await execute(d);
    assert.equal(report.result, "PASS");
    assert.equal(report.statementResult.completed, program.steps.length);
    assert.equal(report.typedResult, null);
    assert.equal(m.opened, 7);
    assert.equal(m.closed, 7);
    for (const r of m.reviews)
      assert.equal(r.details.statementProgram.planSha256, program.planSha256);
    const review = await readBoundStatementJournal(d, report.statementRunId);
    assert.equal(review.parentMatched, true);
    assert.equal(review.parentClean, true);
    assert.equal(review.claimsConsistent, true);
    assert.equal(review.release, "INCONCLUSIVE");
    assert.equal(
      (await dispatch(["bound-statement-review", d, report.statementRunId]))
        .code,
      4,
    );
    for (const f of await readdir(d))
      assert.doesNotMatch(
        await readFile(join(d, f), "utf8"),
        /ALTER TABLE|persistivo_typed_role|CREATE ROLE|synthetic/,
      );
  }));
for (const options of [
  { unknownAt: 2 },
  { badSnapshot: true },
  { runtime: { cleanupError: true } },
])
  test(
    "unverified statement or cleanup does not qualify " +
      JSON.stringify(options),
    async () =>
      root(async (d) => {
        const { report } = await execute(d, options);
        assert.notEqual(report.result, "PASS");
        const r = await readBoundStatementJournal(d, report.statementRunId);
        assert.equal(r.claimsConsistent, false);
      }),
  );
test("declined execution and invalid parent prevent session startup", async () =>
  root(async (d) => {
    const { report, m } = await execute(d, { runtime: { deny: "execute" } });
    assert.equal(report.statementRunId, null);
    assert.equal(m.opened, 0);
    await assert.rejects(
      createBoundStatementJournal(d, {
        parentRunId: "a".repeat(32),
        configSha256: digest,
        targetSha256: digest,
        executionSha256: digest,
        planSha256: program.planSha256,
      }),
    );
    assert.throws(() =>
      parseBoundStatement({
        schemaVersion: 1,
        kind: "bound-statement-journal",
        runId: "a".repeat(32),
        binding: {
          parentRunId: "a".repeat(32),
          configSha256: digest,
          targetSha256: digest,
          executionSha256: digest,
          planSha256: program.planSha256,
        },
      }),
    );
  }));
test("fixed snapshot journal refuses arbitrary observed digest even with valid shape", async () =>
  root(async (d) => {
    const j = await createStatementJournal(d);
    for (const s of program.steps) {
      const e = {
        ordinal: s.spec.ordinal,
        statementSha256: s.spec.sha256,
        phase: "intent",
        result: null,
        sqlState: null,
        observationSha256: null,
      };
      await j.append(e);
      if (s.snapshot) {
        await assert.rejects(
          j.append({
            ...e,
            phase: "observed",
            result: "OK",
            observationSha256: "a".repeat(64),
          }),
          /SNAPSHOT_DIGEST/,
        );
        break;
      }
      await j.append({ ...e, phase: "observed", result: "OK" });
    }
  }));
