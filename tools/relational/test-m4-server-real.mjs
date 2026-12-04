import assert from "node:assert/strict";
import { mkdtemp, realpath, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rehearseRelational } from "../../dist/packages/adapters/src/relational-service.js";
import { readRelationalEvidence } from "../../dist/packages/adapters/src/relational-evidence.js";
import { reviewM5RelationalRun } from "../../dist/packages/adapters/src/m5-evidence-review.js";
import { importM5Report, compareM5Reports, formatM5Report } from "../../dist/packages/core/src/m5-evidence.js";
import { m4Plan, expandContractPlan, projection, baseFields, backupFaults } from "../../tests/m4-real-fixture.mjs";
const [engine, version, image] = process.argv.slice(2);
assert.ok(["mysql", "mariadb"].includes(engine));
assert.match(image ?? "", /^sha256:[a-f0-9]{64}$/);
const root = await mkdtemp(join(await realpath(tmpdir()), "persistivo-m4-server-"));
let complete = false;
try {
  const file = join(root, "plan.json");
  const p = m4Plan(engine, version);
  const run = async (plan, approve = async () => true) => {
    await writeFile(file, JSON.stringify(plan));
    return rehearseRelational(root, "plan.json", image, approve);
  };
  const phases = [];
  const observed = await run(p, async (r) => { phases.push(r.details.operation ?? r.phase); return true; });
  assert.equal(observed.result, "PASS", JSON.stringify(observed));
  assert.equal(observed.evidencePersisted, true);
  assert.equal(observed.cleanup, "CLEANED");
  assert.equal(observed.backupVerified, true);
  assert.equal(phases.length, 3);
  assert.equal(phases.at(-1), "independent-restore");
  const evidence = await readRelationalEvidence(root, observed.runId);
  assert.equal(evidence.planBinding.bound, true);
  const lock = evidence.checkTrace.find((c) => c.id === "contended");
  assert.equal(lock.actual, 1);
  assert.ok(lock.elapsedMs >= 500);
  assert.equal(evidence.checkTrace.find((c) => c.id === "m4_idempotence_repeated").actual, 0);
  const m5=await reviewM5RelationalRun(root,observed.runId);
  assert.equal(m5.report.engine,engine);
  assert.equal(m5.report.cleanup,"CLEANED");
  assert.equal(m5.report.recovery,"VERIFIED");
  assert.ok(m5.report.startedAt && m5.report.finishedAt);
  assert.ok(m5.report.assertions.length>0 && m5.report.observations.length>0);
  assert.equal(importM5Report(m5).release,"INCONCLUSIVE");
  assert.doesNotMatch(formatM5Report(m5,"json"),/CREATE TABLE|INSERT INTO|ALTER TABLE/);
  const negative = structuredClone(p);
  negative.m4.checkpoints[2].checks[0].expected = 1;
  const failed = await run(negative);
  assert.equal(failed.result, "FAIL", JSON.stringify(failed));
  assert.equal(failed.cleanup, "CLEANED");
  assert.equal(failed.backupVerified, false);
  assert.equal(failed.stages[1].partialEffects, true);
  assert.equal(failed.checkTrace.some((c) => c.id === "pass_two"), false);
  const negativeM5=await reviewM5RelationalRun(root,failed.runId);
  assert.equal(negativeM5.report.outcome,"FAIL");
  assert.ok(negativeM5.report.assertions.some(a=>a.verdict==="FAIL"));
  assert.equal(compareM5Reports(m5,negativeM5,m5.sha256).causalAttribution,false);
  const predecessor = await readRelationalEvidence(root, failed.runId);
  const stage = predecessor.evidence.stages.at(-1);
  const compensation = structuredClone(p);
  compensation.setup.push(...p.up.slice(0, 2));
  compensation.up = [{ kind: "backfill-null", table: "orders", column: "currency", value: "ARS" }];
  compensation.down = []; compensation.forward = [];
  compensation.beforeChecks = [projection("preserved", baseFields, [[1, 10]])];
  compensation.m4.checkpoints = [{ id: "pre", stage: "up", after: 0, checks: [{ id: "prior_rows", kind: "count", table: "orders", expected: 1 }] }];
  delete compensation.m4.idempotence;
  compensation.m4.compensation = { runId: failed.runId, sourceSha256: predecessor.evidence.sourceSha256,
    planSha256: predecessor.evidence.planSha256, evidenceSha256: predecessor.sha256, stage: "up",
    schemaSha256: stage.schemaSha256, dataSha256: stage.dataSha256 };
  const recovered = await run(compensation);
  assert.equal(recovered.result, "PASS", JSON.stringify(recovered));
  assert.equal(recovered.cleanup, "CLEANED");
  const unbound = structuredClone(compensation);
  unbound.m4.compensation.evidenceSha256 = "0".repeat(64);
  await assert.rejects(run(unbound), /M4_COMPENSATION/);
  const denied = await run(p, async (r) => r.details.operation !== "independent-restore");
  assert.notEqual(denied.result, "PASS");
  assert.equal(denied.cleanup, "CLEANED");
  assert.equal(denied.backupVerified, false);
  const expanded = await run(expandContractPlan(engine, version));
  assert.equal(expanded.result, "PASS", JSON.stringify(expanded));
  assert.equal(expanded.checkTrace.find((c) => c.id === "legacy").actual, 0);
  assert.equal(expanded.checkTrace.find((c) => c.id === "modern").actual, 0);
  for(const fault of backupFaults){
    const damaged=structuredClone(p);damaged.m4.backupFault=fault;
    const report=await run(damaged);
    assert.equal(report.result,"FAIL",fault.kind+": "+JSON.stringify(report));
    assert.equal(report.backupVerified,false);
    assert.equal(report.cleanup,"CLEANED");
    assert.equal(report.evidencePersisted,true);
  }
  const controller=new AbortController();
  await writeFile(file,JSON.stringify(p));
  const cancelled=await rehearseRelational(root,"plan.json",image,async()=>true,controller.signal,event=>{
    if(event.checkpoint==="up:intent:contended")controller.abort();
  });
  assert.equal(controller.signal.aborted,true);
  assert.notEqual(cancelled.result,"PASS");
  assert.equal(cancelled.cleanup,"CLEANED");
  assert.equal(cancelled.backupVerified,false);
  const cancelledM5=await reviewM5RelationalRun(root,cancelled.runId);
  assert.equal(cancelledM5.report.executionStatus,"CANCELLED");
  assert.equal(cancelledM5.report.outcome,"CANCELLED");
  for(const mode of ["disconnect","timeout"]){
    const interrupted=structuredClone(p);interrupted.m4.executionFault={stage:"up",ordinal:2,mode};
    const result=await run(interrupted);
    assert.equal(result.result,"INCONCLUSIVE",mode+": "+JSON.stringify(result));
    assert.equal(result.cleanup,"CLEANED");
    assert.equal(result.backupVerified,false);
  }
  const midWait=new AbortController();let entered=false;
  await writeFile(file,JSON.stringify(p));
  const waiting=await rehearseRelational(root,"plan.json",image,async()=>true,midWait.signal,event=>{
    if(event.checkpoint==="lock:waiting:contended"){entered=true;setTimeout(()=>midWait.abort(),100);}
  });
  assert.equal(entered,true);assert.equal(midWait.signal.aborted,true);
  assert.notEqual(waiting.result,"PASS");assert.equal(waiting.cleanup,"CLEANED");
  const destructive=structuredClone(p);
  destructive.down=[{kind:"delete-equal",table:"orders",column:"id",value:1},{kind:"drop-column",table:"orders",column:"currency"}];
  const lost=await run(destructive);
  assert.equal(lost.result,"FAIL",JSON.stringify(lost));
  assert.equal(lost.stages.at(-1).stage,"down");
  assert.equal(lost.backupVerified,false);
  assert.equal(lost.cleanup,"CLEANED");
  complete = true;
  console.log("M4_" + engine.toUpperCase() + "_REAL=PASS");
  console.log("M5_" + engine.toUpperCase() + "_REAL=PASS");
} finally {
  if (complete) await rm(root, { recursive: true, force: true });
  else console.error("RECOVERY_PROJECT_PRESERVED=" + root);
}
