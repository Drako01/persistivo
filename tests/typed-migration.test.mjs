import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseTypedMigration,
  operationKinds,
} from "../dist/packages/core/src/typed-migration-contract.js";
import {
  initialFixtureState,
  transition,
  fixtureMetrics,
} from "../dist/packages/core/src/typed-migration-state.js";
import { planTypedMigration } from "../dist/packages/core/src/typed-migration-plan.js";
import {
  classifyGroupOutcome,
  reconcileGroupObservation,
} from "../dist/packages/core/src/typed-migration-outcome.js";
import {
  compileTypedGroup,
  snapshotSql,
  typedSetup,
} from "../dist/packages/adapters/src/typed-migration-sql.js";
import {
  expectedSnapshot,
  observeTypedSnapshot,
} from "../dist/packages/adapters/src/typed-migration-observation.js";
import {
  qualificationProgram,
  qualifyTypedFixture,
} from "../dist/packages/adapters/src/typed-migration-qualification.js";
import {
  migrationSafety,
  safetySummary,
} from "../dist/packages/core/src/migration-safety.js";
const group = (operations, mode = "commit", expected = "success") => ({
  operations: operations.map((kind) => ({ kind })),
  mode,
  expected,
});
const scenario = (...groups) => ({
  schemaVersion: 1,
  kind: "typed-fixture-migration",
  groups,
});
test("fixed contract accepts all operation enums, no SQL or arbitrary identifiers", () => {
  assert.equal(
    parseTypedMigration(scenario(group(operationKinds))).groups[0].operations
      .length,
    15,
  );
  for (const bad of [
    { kind: "raw-sql" },
    { kind: "add-reference", sql: "CANARY" },
    { kind: "add-reference", table: "foreign" },
    { kind: "__proto__" },
  ]) {
    assert.throws(() =>
      parseTypedMigration(
        scenario({ ...group(["add-reference"]), operations: [bad] }),
      ),
    );
  }
});
for (const value of [
  null,
  {},
  scenario(),
  scenario(...Array(17).fill(group(["add-reference"]))),
  scenario(group(Array(17).fill("add-reference"))),
  scenario(...Array(5).fill(group(Array(16).fill("add-reference")))),
  scenario(group(["add-reference"], "commit", "constraint-failure")),
  scenario(group(["add-reference"], "other")),
  scenario(group(["add-reference"], "rollback", "other")),
]) {
  test(
    "reject malformed or over-budget typed plan " +
      JSON.stringify(value).slice(0, 80),
    () => assert.throws(() => parseTypedMigration(value)),
  );
}
const transitions = [
  ["add-reference", "reference", "nullable-empty"],
  ["backfill-reference", "reference", "nullable-filled"],
  ["require-reference", "reference", "required"],
  ["add-index", "index", true],
  ["drop-index", "index", false],
  ["relax-reference", "reference", "nullable-filled"],
  ["drop-reference", "reference", "absent"],
  ["add-status", "status", "nullable-empty"],
  ["backfill-status", "status", "nullable-filled"],
  ["require-status", "status", "required"],
  ["relax-status", "status", "nullable-filled"],
  ["drop-status", "status", "absent"],
  ["add-amount-check", "amountCheck", "not-valid"],
  ["validate-amount-check", "amountCheck", "validated"],
  ["drop-amount-check", "amountCheck", "absent"],
];
for (const [i, [kind, key, value]] of transitions.entries())
  test("state transition " + kind, () => {
    let s = initialFixtureState();
    for (const [prior] of transitions.slice(0, i))
      s = transition(s, prior).state;
    const before = structuredClone(s),
      next = transition(s, kind);
    assert.equal(next.ok, true);
    assert.equal(next.state[key], value);
    assert.deepEqual(s, before);
    assert.equal(fixtureMetrics(next.state).amountTotal, 100);
  });
test("index dependency blocks reference removal; duplicate operations and unfilled constraints stop", () => {
  const s = transition(initialFixtureState(), "add-reference").state;
  assert.equal(transition(s, "add-reference").reason, "PRECONDITION");
  assert.equal(transition(s, "require-reference").reason, "CONSTRAINT_FAILURE");
  assert.equal(
    transition(transition(s, "add-index").state, "drop-reference").reason,
    "PRECONDITION",
  );
});
test("fixed plan has six groups and restores initial state; explicit rollback leaves state unchanged", () => {
  const p = planTypedMigration(qualificationProgram());
  assert.equal(p.blocked, false);
  assert.equal(p.groups.length, 6);
  assert.deepEqual(
    p.groups.map((x) => x.outcome),
    [
      "PLANNED_CONSTRAINT_FAILURE",
      "PLANNED_COMMIT",
      "PLANNED_ROLLBACK",
      "PLANNED_COMMIT",
      "PLANNED_ROLLBACK",
      "PLANNED_COMMIT",
    ],
  );
  assert.deepEqual(p.finalState, initialFixtureState());
  assert.equal(p.groups[0].failureAt, 2);
  for (const g of p.groups.filter((g) => g.mode === "rollback"))
    assert.deepEqual(g.before, g.after);
  assert.equal(p.executable, false);
});
test("unexpected failure stops subsequent groups and cannot compile blocked group", () => {
  const p = planTypedMigration(
    scenario(group(["require-reference"]), group(["add-reference"])),
  );
  assert.equal(p.blocked, true);
  assert.equal(p.groups.length, 1);
  assert.throws(() => compileTypedGroup(p.groups[0]));
});
test("expected constraint error must be the last operation and not a missing precondition", () => {
  for (const ops of [
    ["require-reference"],
    ["add-reference", "require-reference", "add-status"],
    ["add-reference", "backfill-reference"],
  ]) {
    assert.equal(
      planTypedMigration(scenario(group(ops, "rollback", "constraint-failure")))
        .blocked,
      true,
    );
  }
});
test("compiler only emits fixed qualified fixture operations and explicit transactions", () => {
  for (const g of planTypedMigration(qualificationProgram()).groups) {
    const s = compileTypedGroup(g);
    assert.match(s, /^BEGIN; SET LOCAL ROLE persistivo_typed_role;/);
    assert.match(s, g.mode === "commit" ? /COMMIT;$/ : /ROLLBACK;$/);
    assert.doesNotMatch(s, /CASCADE|COPY|PROGRAM|PUBLIC/);
  }
  assert.throws(() =>
    compileTypedGroup({
      ...planTypedMigration(qualificationProgram()).groups[0],
      operations: ["constructor"],
    }),
  );
});
test("group results distinguish expected SQLSTATE, unexpected error, timeout unknown and observed mismatch", () => {
  const [failure, commit, rollback] = planTypedMigration(
    qualificationProgram(),
  ).groups;
  assert.equal(
    classifyGroupOutcome(failure, { kind: "sql-error", sqlState: "23502" }),
    "EXPECTED_FAILURE",
  );
  assert.equal(classifyGroupOutcome(failure, { kind: "success" }), "FAIL");
  assert.equal(
    classifyGroupOutcome(failure, { kind: "sql-error", sqlState: "55P03" }),
    "FAIL",
  );
  assert.equal(
    classifyGroupOutcome(commit, { kind: "unknown" }),
    "INCONCLUSIVE",
  );
  assert.equal(classifyGroupOutcome(commit, { kind: "success" }), "COMMITTED");
  assert.equal(
    classifyGroupOutcome(rollback, { kind: "success" }),
    "ROLLED_BACK",
  );
  assert.equal(reconcileGroupObservation("COMMITTED", false), "FAIL");
  assert.equal(reconcileGroupObservation("INCONCLUSIVE", true), "INCONCLUSIVE");
});
test("exact snapshot rejects altered data, catalog, constraint validation and duplicate fields", () => {
  const s = planTypedMigration(qualificationProgram()).groups[3].after,
    expected = expectedSnapshot(s);
  assert.equal(observeTypedSnapshot(JSON.stringify(expected), s).rows, 4);
  for (const key of Object.keys(expected))
    assert.throws(() =>
      observeTypedSnapshot(JSON.stringify({ ...expected, [key]: [] }), s),
    );
  assert.throws(() =>
    observeTypedSnapshot(
      JSON.stringify(expected).replace('"rows":', '"rows":[],"rows":'),
      s,
    ),
  );
});
function fake(options = {}) {
  const p = planTypedMigration(qualificationProgram()),
    calls = [];
  let i = 0,
    state = initialFixtureState();
  return {
    calls,
    query: async (sql) => {
      if (sql === typedSetup) return "";
      if (options.badBefore && i === 0 && calls.length === 1) return "{}";
      calls.push("snapshot");
      if (options.badAfter === i && i > 0) return "{}";
      return JSON.stringify(expectedSnapshot(state));
    },
    execute: async (sql) => {
      calls.push("execute");
      const g = p.groups[i++];
      assert.equal(sql, compileTypedGroup(g));
      if (options.unknown === i) return { kind: "unknown" };
      if (options.unexpected === i)
        return { kind: "sql-error", sqlState: "55P03" };
      state = g.after;
      return g.expected === "constraint-failure"
        ? { kind: "sql-error", sqlState: "23502" }
        : { kind: "success" };
    },
  };
}
test("qualification validates all groups and emits hashes only", async () => {
  const m = fake(),
    r = await qualifyTypedFixture(m);
  assert.equal(r.result, "PASS");
  assert.equal(r.checks.length, 6);
  assert.equal(r.release, "INCONCLUSIVE");
  assert.equal(r.checks[0].beforeSha256, r.checks[5].afterSha256);
  assert.doesNotMatch(
    JSON.stringify(r),
    /ALTER TABLE|synthetic|persistivo_typed_role/,
  );
});
test("precondition failure, uncertain execute and unexpected errors stop without retry", async () => {
  for (const [options, result, count] of [
    [{ badBefore: true }, "BLOCKED", 0],
    [{ unknown: 2 }, "INCONCLUSIVE", 2],
    [{ unexpected: 2 }, "FAIL", 2],
    [{ badAfter: 2 }, "FAIL", 2],
  ]) {
    const m = fake(options),
      r = await qualifyTypedFixture(m);
    assert.equal(r.result, result);
    assert.equal(m.calls.filter((c) => c === "execute").length, count);
  }
});
for (const [kind, category] of [
  ["drop-table", "destructive"],
  ["create-index-concurrently", "nontransactional"],
  ["set-not-null", "validation-required"],
  ["create-table", "additive"],
  ["unsupported", "unsupported"],
  ["constructor", "unsupported"],
]) {
  test("offline safety classification " + kind, () => {
    const r = migrationSafety(kind);
    assert.equal(r.category, category);
    assert.equal(r.executable, false);
  });
}
test("unrecognized lexical files remain unknown even without statement spans", () => {
  const r = safetySummary([
    { status: "unsupported", statements: [] },
    {
      status: "partial",
      statements: [{ kind: "create-table" }, { kind: "drop-table" }],
    },
  ]);
  assert.equal(r.unknownSources, 1);
  assert.equal(r.counts.additive, 1);
  assert.equal(r.counts.destructive, 1);
  assert.equal(r.verdict, "BLOCKED");
});
