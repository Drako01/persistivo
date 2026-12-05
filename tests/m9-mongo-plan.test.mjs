import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileMongoFixturePlan } from "../dist/packages/core/src/mongodb-plan.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";

const input = { schemaVersion: 1, kind: "mongodb-synthetic-plan", version: "8.0.0", seed: 42, rows: 12, variant: "safe" };

test("MongoDB synthetic command plan is deterministic and independently models document validators", () => {
  const plan = compileMongoFixturePlan(input);
  assert.deepEqual(plan, compileMongoFixturePlan(input));
  assert.equal(plan.setup[1].documents.length, 12);
  assert.equal(plan.beforeChecks[1].expected, 12);
  assert.equal(plan.afterChecks[1].expected, 0);
  assert.equal(plan.transactionClaim, false);
  assert.equal(plan.beforeChecks.find(c=>c.id==="currency-index").expected,0);
  assert.equal(plan.afterChecks.find(c=>c.id==="currency-index").expected,1);
  assert.equal(plan.beforeChecks.find(c=>c.id==="currency-validator").expected,0);
  assert.equal(plan.afterChecks.find(c=>c.id==="currency-validator").expected,1);
  assert.deepEqual(plan.forward, plan.up);
  assert.ok(plan.up.some((op) => op.update));
  const regressed = compileMongoFixturePlan({ ...input, variant: "regressed" });
  assert.ok(!regressed.up.some((op) => op.update));
  for (const bad of [{ ...input, script: "db.dropDatabase()" }, { ...input, rows: 1000 }, { ...input, seed: -1 }, { ...input, version: "7.0.0" }])
    assert.throws(() => compileMongoFixturePlan(bad));
});

test("CLI and localized UI bind MongoDB fixture review without raw data", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-mongo-plan-")));
  try {
    await writeFile(join(root, "plan.json"), JSON.stringify(input));
    const result = await dispatch(["mongodb-fixture-plan", root, "plan.json"]);
    assert.equal(result.stderr, "");
    assert.equal(result.code, 4);
    const report = JSON.parse(result.stdout);
    assert.equal(report.execution, "NOT_RUN");
    assert.equal(report.executable, false);
    assert.doesNotMatch(result.stdout, /documents|aggregate|collMod/);
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const ui = projectProductResult(locale, "mongoFixturePlan", report);
      assert.equal(ui.tables[0].rows.length, 4);
      assert.equal(ui.tables[1].rows.length, 7);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("owned MongoDB report preserves negative invariants and inconclusive release", () => {
  const result = projectProductResult("es-AR","mongoRehearse",{
    kind:"mongodb-owned-rehearsal",result:"FAIL",cleanup:"CLEANED",
    planSha256:"a".repeat(64),stages:[{name:"up",checks:[{id:"missing-currency",expected:0,actual:12,result:"FAIL"}]}],
  });
  assert.ok(result.metrics.some(row=>row[1]==="INCONCLUSIVE"));
  assert.deepEqual(result.tables[0].rows[0],["up","missing-currency",12,"FAIL"]);
});
