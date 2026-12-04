import test from "node:test";
import assert from "node:assert/strict";
import {
  appendFile,
  mkdtemp,
  realpath,
  rm,
  writeFile,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { relationalCommerceFixture } from "../dist/packages/core/src/relational-commerce-fixture.js";
import {
  compileRelationalPlan,
  compilePostgresCommerceFixture,
} from "../dist/packages/core/src/relational-plan.js";
import { rehearseRelational } from "../dist/packages/adapters/src/relational-service.js";
import { reviewRelationalJournal } from "../dist/packages/adapters/src/relational-journal.js";
import { readRelationalEvidence } from "../dist/packages/adapters/src/relational-evidence.js";

const fixture = {
  schemaVersion: 1,
  seed: 123,
  rows: 8,
  clock: "2026-01-02T03:04:05.000Z",
  profile: "commerce",
};
const db = new DatabaseSync(":memory:");
const sqliteVersion = db
  .prepare("SELECT sqlite_version() AS version")
  .get().version;
db.close();
function plan(engine, version, profile = "commerce") {
  return {
    schemaVersion: 1,
    engine,
    version,
    fixture: { ...fixture, profile },
    setup: [],
    up: [
      {
        kind: "create-index",
        table: "m3_orders",
        index: "m3_reference_unique",
        columns: ["reference"],
        unique: true,
      },
    ],
    down: [],
    forward: [],
    beforeChecks: [],
    afterChecks: [],
  };
}

test("commerce fixtures are deterministic, bounded and typed for each relational engine", () => {
  const first = relationalCommerceFixture(fixture);
  assert.deepEqual(first, relationalCommerceFixture({ ...fixture }));
  assert.notDeepEqual(
    first,
    relationalCommerceFixture({ ...fixture, seed: 124 }),
  );
  assert.equal(first.manifest.materializedRows, 18);
  assert.equal(first.manifest.precision, "integer-minor-units-2");
  for (const [engine, version] of [
    ["sqlite", sqliteVersion],
    ["mysql", "8.4.4"],
    ["mariadb", "11.4.5"],
  ]) {
    const compiled = compileRelationalPlan(plan(engine, version));
    assert.equal(compiled.setup.length, 21);
    assert.equal(compiled.rejectionProbes.length, 3);
    assert.equal(compiled.beforeChecks.length, engine === "sqlite" ? 10 : 12);
    if (engine !== "sqlite")
      assert.match(compiled.setup[1].sql, /DECIMAL\(12,2\)/);
    assert.deepEqual(compiled.beforeChecks, compiled.afterChecks);
    assert.equal(compiled.fixture.seed, 123);
    assert.match(compiled.setup[1].sql, /FOREIGN KEY/);
    assert.match(compiled.setup[2].sql, /FOREIGN KEY/);
  }
  const pg = compilePostgresCommerceFixture(fixture);
  assert.equal(pg.setup.length, 21);
  assert.equal(pg.checks.length, 12);
  assert.match(pg.setup[1].sql, /DECIMAL\(12,2\)/);
  assert.deepEqual(pg, compilePostgresCommerceFixture({ ...fixture }));
});

test("fixture rejects external data, invalid clocks and unbounded row counts", () => {
  for (const change of [
    { rows: 21 },
    { rows: 7 },
    { clock: "2026-02-30T03:04:05.000Z" },
    { clock: "2026-01-01" },
    { seed: -1 },
    { profile: "external" },
    { dump: "production.sql" },
  ]) {
    assert.throws(() => relationalCommerceFixture({ ...fixture, ...change }));
  }
});

test("real SQLite applies the synthetic commerce fixture only to its owned target", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-commerce-"));
  try {
    for (const profile of ["commerce", "duplicate-reference"]) {
      await writeFile(
        join(root, "plan.json"),
        JSON.stringify(plan("sqlite", sqliteVersion, profile)),
      );
      const approvals = [];
      const result = await rehearseRelational(
        root,
        "plan.json",
        undefined,
        async (r) => {
          approvals.push(r);
          return true;
        },
      );
      assert.deepEqual(
        approvals.map((r) => r.phase),
        ["provision", "execute"],
      );
      assert.equal(result.cleanup, "CLEANED");
      assert.equal(result.evidencePersisted, true);
      assert.equal(result.stages[0].checks.length, 10);
      assert.equal(result.result, profile === "commerce" ? "PASS" : "FAIL");
      const journal = await reviewRelationalJournal(root, result.runId);
      assert.equal(journal.sourceTrace.length, 22);
      assert.deepEqual(
        journal.rejectionProbes.map((p) => [
          p.expectedCode,
          p.observedCode,
          p.result,
        ]),
        [
          ["1555", "1555", "OK"],
          ["787", "787", "OK"],
          ["1299", "1299", "OK"],
        ],
      );
      assert.equal(
        journal.sourceTrace[0].sourceRef.pointer,
        "/fixture/generated/0",
      );
      assert.equal(journal.sourceTrace.at(-1).sourceRef.pointer, "/up/0");
      assert.equal(
        new Set(journal.sourceTrace.map((x) => x.sourceRef.sourceSha256)).size,
        1,
      );
      const evidence = await readRelationalEvidence(root, result.runId);
      assert.equal(evidence.planBinding.bound, true);
      assert.equal(evidence.planBinding.statements, 22);
      assert.equal(evidence.rehearsalSnapshots.length, 2);
      assert.equal(evidence.rehearsalSnapshots[0].drift.comparable, true);
      assert.equal(evidence.rehearsalSnapshots[0].drift.changes.length, 3);
      assert.equal(evidence.rehearsalSnapshots[1].drift.comparable, true);
      if (profile === "commerce") {
        const manifest = join(
          root,
          "relational-plan-" + result.runId + ".json",
        );
        const original = await readFile(manifest);
        await appendFile(manifest, "\n");
        await assert.rejects(
          readRelationalEvidence(root, result.runId),
          /RELATIONAL_PLAN_EVIDENCE_UNBOUND/,
        );
        await writeFile(manifest, original);
        const file = `relational-snapshot-${result.runId}-up-snapshot-after.json`;
        await appendFile(join(root, file), "\n");
        await assert.rejects(
          readRelationalEvidence(root, result.runId),
          /REHEARSAL_SNAPSHOT_UNBOUND/,
        );
      }
      if (profile === "duplicate-reference") {
        assert.equal(result.stages[1].rollbackVerified, true);
        assert.equal(
          result.stages[1].snapshot.dataSha256,
          result.stages[0].snapshot.dataSha256,
        );
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
