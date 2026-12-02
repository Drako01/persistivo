import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  qualifyDockerSuite,
  parseSuiteBinding,
  reviewQualificationSuite,
  reviewQualificationSuiteFile,
} from "../dist/packages/adapters/src/qualification-suite.js";
import { mockDocker, config, digest } from "./runtime-test-fixtures.mjs";
import { independentMock } from "./independent-runtime-fixtures.mjs";
import {
  typedSetup,
  compileTypedGroup,
} from "../dist/packages/adapters/src/typed-migration-sql.js";
import { qualificationProgram } from "../dist/packages/adapters/src/typed-migration-qualification.js";
import { planTypedMigration } from "../dist/packages/core/src/typed-migration-plan.js";
import { initialFixtureState } from "../dist/packages/core/src/typed-migration-state.js";
import { expectedSnapshot } from "../dist/packages/adapters/src/typed-migration-observation.js";
import { DockerSqlError } from "../dist/packages/adapters/src/docker-local.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
async function root(fn) {
  const d = await realpath(await mkdtemp(join(tmpdir(), "persistivo-suite-")));
  try {
    await fn(d);
  } finally {
    await rm(d, { recursive: true, force: true });
  }
}
function mocks(options = {}) {
  const a = mockDocker(options.runtime),
    b = independentMock(options.independent),
    reviews = [];
  let independent = false,
    groups = 0,
    state = initialFixtureState();
  const plan = planTypedMigration(qualificationProgram());
  const run = async (args, timeout, input) => {
    if (independent) return b.run(args, timeout, input);
    if (args.includes("VERBOSITY=verbose")) {
      const sql = args.at(-1);
      if (sql === typedSetup) return "";
      if (sql.startsWith("BEGIN;")) {
        const g = plan.groups[groups++];
        assert.equal(sql, compileTypedGroup(g));
        state = g.after;
        if (g.expected === "constraint-failure")
          throw new DockerSqlError("23502");
        return "";
      }
      return JSON.stringify(expectedSnapshot(state));
    }
    const result = await a.run(args, timeout, input);
    if (args[1] === "ls" && result.trim() === "") independent = true;
    return result;
  };
  return {
    a,
    b,
    run,
    reviews,
    approve: async (r) => {
      reviews.push(r.phase);
      return options.denyAt !== reviews.length;
    },
    guard: { current: async () => true, cancelled: () => false },
  };
}
test("suite composes runtime, typed and independent recovery with four approvals and consistent local evidence", async () =>
  root(async (d) => {
    const m = mocks(),
      r = await qualifyDockerSuite(
        d,
        config,
        digest,
        m.run,
        m.approve,
        m.guard,
      );
    assert.equal(r.result, "PASS");
    assert.equal(r.review.claimsConsistent, true);
    assert.deepEqual(m.reviews, [
      "provision",
      "execute",
      "provision",
      "execute",
    ]);
    assert.equal(r.review.release, "INCONCLUSIVE");
    assert.equal(r.review.executable, false);
    await writeFile(join(d, "suite.json"), JSON.stringify(r.binding));
    assert.equal(
      (await reviewQualificationSuiteFile(d, "suite.json")).claimsConsistent,
      true,
    );
    assert.equal(
      (await dispatch(["qualification-suite-review", d, "suite.json"])).code,
      4,
    );
    const wrong = await reviewQualificationSuite(d, {
      ...r.binding,
      configSha256: "f".repeat(64),
    });
    assert.equal(wrong.claimsConsistent, false);
    assert.throws(() =>
      parseSuiteBinding({ ...r.binding, typedRunId: r.binding.runtimeRunId }),
    );
  }));
test("suite stops before independent provisioning if runtime fails or cleanup is unverified", async () =>
  root(async (d) => {
    const m = mocks({ runtime: { cleanupError: true } }),
      r = await qualifyDockerSuite(
        d,
        config,
        digest,
        m.run,
        m.approve,
        m.guard,
      );
    assert.equal(r.result, "BLOCKED");
    assert.equal(r.stage, "runtime");
    assert.equal(m.b.calls.length, 0);
    assert.equal(r.binding, null);
  }));
test("second-stage denial never executes independent restore or claims completion", async () =>
  root(async (d) => {
    const m = mocks({ denyAt: 4 }),
      r = await qualifyDockerSuite(
        d,
        config,
        digest,
        m.run,
        m.approve,
        m.guard,
      );
    assert.equal(r.result, "BLOCKED");
    assert.equal(r.stage, "independent");
    assert.equal(r.binding, null);
    assert.equal(
      m.b.calls.some((x) => x.args.includes("pg_restore")),
      false,
    );
  }));
