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
import {
  createTypedExecutionJournal,
  readTypedExecutionJournal,
} from "../dist/packages/adapters/src/typed-execution-store.js";
import {
  qualifyTypedFixture,
  qualificationProgram,
  typedProgramSha256,
  typedReviewProgram,
} from "../dist/packages/adapters/src/typed-migration-qualification.js";
import { expectedSnapshot } from "../dist/packages/adapters/src/typed-migration-observation.js";
import { initialFixtureState } from "../dist/packages/core/src/typed-migration-state.js";
import { planTypedMigration } from "../dist/packages/core/src/typed-migration-plan.js";
import {
  typedSetup,
  compileTypedGroup,
} from "../dist/packages/adapters/src/typed-migration-sql.js";
import {
  parseTypedCheckpoint,
  parseTypedBinding,
} from "../dist/packages/core/src/typed-execution-journal.js";
import { qualifyRuntime } from "../dist/packages/adapters/src/runtime-qualification.js";
import {
  createRuntimeJournal,
  readRuntimeJournal,
} from "../dist/packages/adapters/src/runtime-journal-store.js";
import { DockerSqlError } from "../dist/packages/adapters/src/docker-local.js";
import { mockDocker, config, digest, id } from "./runtime-test-fixtures.mjs";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
const binding = () => ({
  programSha256: typedProgramSha256(),
  parentRunId: null,
  configSha256: null,
  targetSha256: null,
  executionSha256: null,
});
const hash = "a".repeat(64);
async function root(fn) {
  const d = await realpath(await mkdtemp(join(tmpdir(), "persistivo-typed-")));
  try {
    await fn(d);
  } finally {
    await rm(d, { recursive: true, force: true });
  }
}
function transport(options = {}) {
  const groups = planTypedMigration(qualificationProgram()).groups;
  let state = initialFixtureState(),
    i = 0;
  const calls = [];
  return {
    calls,
    query: async (sql) => {
      calls.push(sql === typedSetup ? "setup" : "snapshot");
      if (sql === typedSetup) return "";
      if (options.badAfter === i && i > 0) return "{}";
      return JSON.stringify(expectedSnapshot(state));
    },
    execute: async (sql) => {
      calls.push("execute");
      const g = groups[i++];
      assert.equal(sql, compileTypedGroup(g));
      if (options.unknown === i) return { kind: "unknown" };
      state = g.after;
      return g.expected === "constraint-failure"
        ? { kind: "sql-error", sqlState: "23502" }
        : { kind: "success" };
    },
  };
}
const cp = (phase, extra = {}) => ({
  phase,
  ordinal: 0,
  statementSha256: null,
  beforeSha256: null,
  afterSha256: null,
  outcome: null,
  result: null,
  ...extra,
});
test("durable typed qualification journals exact program and snapshots, all groups observed", async () =>
  root(async (d) => {
    const j = await createTypedExecutionJournal(d, binding()),
      m = transport(),
      r = await qualifyTypedFixture(m, j.append);
    assert.equal(r.result, "PASS");
    assert.equal(r.journalPersisted, true);
    const review = await readTypedExecutionJournal(d, j.runId);
    assert.equal(review.completed, 6);
    assert.equal(review.entries, 15);
    assert.equal(review.claimedResult, "PASS");
    assert.equal(review.parent, "NOT_APPLICABLE");
    assert.equal(review.resumeAuthorized, false);
    assert.equal(review.verdict, "BLOCKED");
    for (const file of await readdir(d))
      assert.doesNotMatch(
        await readFile(join(d, file), "utf8"),
        /ALTER TABLE|CREATE ROLE|persistivo_typed|synthetic/,
      );
  }));
test("journal write failure prevents setup and prevents subsequent mutation", async () => {
  for (const phase of ["setup-intent", "group-intent"]) {
    const m = transport(),
      r = await qualifyTypedFixture(m, async (c) => {
        if (c.phase === phase) throw Error("disk");
      });
    assert.equal(r.result, "INCONCLUSIVE");
    assert.equal(r.journalPersisted, false);
    assert.equal(m.calls.includes("execute"), false);
    if (phase === "setup-intent") assert.deepEqual(m.calls, []);
  }
});
test("unknown outcome stops without retries and journal remains inconclusive", async () =>
  root(async (d) => {
    const j = await createTypedExecutionJournal(d, binding()),
      m = transport({ unknown: 2 }),
      r = await qualifyTypedFixture(m, j.append);
    assert.equal(r.result, "INCONCLUSIVE");
    assert.equal(m.calls.filter((c) => c === "execute").length, 2);
    const review = await readTypedExecutionJournal(d, j.runId);
    assert.equal(review.completed, 1);
    assert.equal(review.uncertain, true);
    assert.equal(review.claimedResult, "INCONCLUSIVE");
  }));
test("interrupted intent is uncertain and cannot resume", async () =>
  root(async (d) => {
    const j = await createTypedExecutionJournal(d, binding());
    await j.append(cp("setup-intent", { statementSha256: hash }));
    const r = await readTypedExecutionJournal(d, j.runId);
    assert.equal(r.interrupted, true);
    assert.equal(r.uncertain, true);
    assert.equal(r.resumeAuthorized, false);
    await assert.rejects(j.append(cp("terminal", { result: "PASS" })));
  }));
test("tampered chain and missing sequence cannot be reviewed", async () =>
  root(async (d) => {
    const j = await createTypedExecutionJournal(d, binding());
    await qualifyTypedFixture(transport(), j.append);
    const names = (await readdir(d)).sort(),
      first = join(d, names[0]),
      bytes = await readFile(first, "utf8");
    await writeFile(first, bytes + " ");
    await assert.rejects(readTypedExecutionJournal(d, j.runId));
    await writeFile(first, bytes);
    await unlink(join(d, names[1]));
    await assert.rejects(readTypedExecutionJournal(d, j.runId));
  }));
test("strict journal rejects inconsistent rollback observation, forged fields and partial parent binding", () => {
  assert.throws(() =>
    parseTypedCheckpoint(
      cp("group-observed", {
        ordinal: 1,
        statementSha256: hash,
        beforeSha256: hash,
        afterSha256: "b".repeat(64),
        outcome: "ROLLED_BACK",
        result: "PASS",
      }),
    ),
  );
  assert.throws(() =>
    parseTypedCheckpoint({
      ...cp("setup-intent", { statementSha256: hash }),
      sql: "CANARY",
    }),
  );
  assert.throws(() =>
    parseTypedBinding({ ...binding(), parentRunId: "a".repeat(32) }),
  );
  assert.throws(() => parseTypedBinding({ ...binding(), configSha256: hash }));
});
test("real parent binding is checked after cleanup; optional typed runtime program reviewed and executed on exact target", async () =>
  root(async (d) => {
    const parent = await createRuntimeJournal(d),
      m = mockDocker(),
      typed = transport(),
      seen = [];
    const run = async (args, timeout, input) => {
      if (args.includes("VERBOSITY=verbose")) {
        assert.equal(args[2], id);
        seen.push(args);
        const sql = args.at(-1);
        if (sql.startsWith("BEGIN; SET LOCAL ROLE persistivo_typed_role;")) {
          const r = await typed.execute(sql);
          if (r.kind === "sql-error") throw new DockerSqlError(r.sqlState);
          return "";
        }
        return typed.query(sql);
      }
      return m.run(args, timeout, input);
    };
    const report = await qualifyRuntime(
      run,
      config,
      digest,
      m.approve,
      m.guard,
      undefined,
      parent.append,
      {
        parentRunId: parent.runId,
        open: (b) => createTypedExecutionJournal(d, b),
      },
    );
    assert.equal(report.result, "PASS");
    assert.equal(report.typedResult.result, "PASS");
    assert.equal(report.cleanup, "CLEANED");
    assert.ok(seen.length > 12);
    assert.deepEqual(
      m.reviews.map((r) => r.details.typedProgram),
      [typedReviewProgram(), typedReviewProgram()],
    );
    const j = await readTypedExecutionJournal(d, report.typedRunId);
    assert.equal(j.parent, "MATCHED");
    assert.equal(j.claimedResult, "PASS");
    const p = await readRuntimeJournal(d, parent.runId);
    assert.equal(j.binding.targetSha256, p.targetSha256);
  }));
test("parent cleanup uncertainty cannot match typed evidence", async () =>
  root(async (d) => {
    const parent = await createRuntimeJournal(d),
      m = mockDocker({ cleanupError: true }),
      typed = transport();
    const run = async (args, timeout) => {
      if (!args.includes("VERBOSITY=verbose")) return m.run(args, timeout);
      const sql = args.at(-1);
      if (sql.startsWith("BEGIN; SET LOCAL ROLE persistivo_typed_role;")) {
        const r = await typed.execute(sql);
        if (r.kind === "sql-error") throw new DockerSqlError(r.sqlState);
        return "";
      }
      return typed.query(sql);
    };
    const report = await qualifyRuntime(
      run,
      config,
      digest,
      m.approve,
      m.guard,
      undefined,
      parent.append,
      {
        parentRunId: parent.runId,
        open: (b) => createTypedExecutionJournal(d, b),
      },
    );
    assert.equal(report.result, "BLOCKED");
    assert.equal(report.typedResult.result, "PASS");
    assert.equal(
      (await readTypedExecutionJournal(d, report.typedRunId)).parent,
      "UNVERIFIED",
    );
  }));
test("typed run review shared CLI and central localized UI never executes", async () =>
  root(async (d) => {
    const j = await createTypedExecutionJournal(d, binding());
    await j.append(cp("setup-intent", { statementSha256: hash }));
    const r = await dispatch(["typed-review", d, j.runId]);
    assert.equal(r.code, 4);
    assert.equal(JSON.parse(r.stdout).uncertain, true);
    assert.equal((await dispatch(["typed-review", d, "../outside"])).code, 4);
    const req = await collectRequest(
      "typedReview",
      async () => j.runId,
      () => true,
    );
    assert.deepEqual(req, { action: "typedReview", runId: j.runId });
    const state = await runWorkflow(d, req);
    for (const locale of ["en", "es-AR", "pt-BR"])
      assert.match(
        render(locale, state, "a".repeat(32)),
        /data-action="typedReview"/,
      );
  }));
