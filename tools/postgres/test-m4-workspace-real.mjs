// End-to-end production service, explicit synthetic test consent, local Docker only.
import assert from "node:assert/strict";
import { mkdtemp, realpath, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { reviewM5Workspace } from "../../dist/packages/adapters/src/m5-workspace-evidence.js";
import { importM5Report, formatM5Report } from "../../dist/packages/core/src/m5-evidence.js";
import { projection, backupFaults } from "../../tests/m4-real-fixture.mjs";
import { tmpdir } from "node:os";
import {
  executeOwnedWorkspace,
  executeIndependentWorkspace,
} from "../../dist/packages/adapters/src/workspace-execution-service.js";

const [version, imageDigest] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0);
assert.match(version ?? "", /^16\.[0-9]{1,2}$/);
assert.match(imageDigest ?? "", /^sha256:[a-f0-9]{64}$/);
const root = await mkdtemp(join(await realpath(tmpdir()), "persistivo-workspace-real-"));
let complete = false;
try {
  await mkdir(join(root, "migrations"));
  const count = (id, expected) => ({id,kind:"count",table:"orders",expected});
  const lock = {id:"contended",kind:"lock-contention",table:"orders",column:"id",value:1,expected:1,timeoutMs:1000};
  const required = (column) => ({id:"required_column",kind:"required-object",object:"column",table:"orders",column,expected:1});
  const project = {schemaVersion:1,engine:"postgresql",version,directory:"migrations",mode:"offline",integrity:{
    schemaVersion:1,up:[count("rows",1),required("ref"),lock],
    down:[count("rows",1),required("reference")],forward:[count("rows",1),required("ref")]
  }};
  const migration = "CREATE TABLE orders (id integer PRIMARY KEY, reference text);\nCREATE INDEX CONCURRENTLY ref_idx ON orders (reference);\nINSERT INTO orders (id) VALUES (1);\n";
  const change = "ALTER TABLE orders RENAME COLUMN reference TO ref;\nDROP INDEX CONCURRENTLY ref_idx;\n";
  await writeFile(join(root,"persistivo.json"),JSON.stringify(project));
  await writeFile(join(root,"migrations","001_initial.sql"),migration);
  await writeFile(join(root,"migrations","002_change.sql"),change);
  await writeFile(join(root,"down.sql"),"ALTER TABLE orders RENAME COLUMN ref TO reference;\nCREATE INDEX CONCURRENTLY ref_idx ON orders (reference);\n");
  await writeFile(join(root,"forward.sql"),change);
  await writeFile(join(root,"recovery.json"),JSON.stringify({schemaVersion:1,kind:"workspace-recovery-selection",down:"down.sql",forward:"forward.sql"}));
  const draft = JSON.parse(await readFile(new URL("../../fixtures/rehearsal-draft.json",import.meta.url),"utf8"));
  draft.engine.version=version;
  draft.imageDigest=imageDigest;
  draft.budgets.runSeconds=600;
  draft.commerceFixture={schemaVersion:1,seed:123,rows:8,clock:"2026-01-02T03:04:05.000Z",profile:"commerce"};
  await writeFile(join(root,"draft.json"),JSON.stringify(draft));
  const phases=[];
  const options={root,project:"persistivo.json",draft:"draft.json",current:()=>true,cancelled:()=>false,approve:async r=>{
    assert.match(r.digest,/^[a-f0-9]{64}$/);
    assert.ok(r.expiresAt>Date.now());
    phases.push(r.phase);
    return true;
  }};
  const denied=await executeOwnedWorkspace({...options,approve:async()=>false});
  assert.equal(denied.report.result,"BLOCKED");
  assert.equal(denied.report.cleanup,"NOT_REQUIRED");
  const observed=await executeOwnedWorkspace({...options,selection:"recovery.json"});
  assert.equal(observed.report.result,"PASS",JSON.stringify(observed));
  assert.equal(observed.evidenceBound,true);
  assert.equal(observed.evidencePersisted,true);
  assert.equal(observed.report.cleanup,"CLEANED");
  assert.deepEqual(phases,["provision","execute"]);
  assert.equal(observed.recoveryReviews.length,2);
  const checks = observed.report.workspaceResult.invariants;
  assert.equal(checks.result,"PASS");
  const measured = checks.observations.find(c=>c.id==="contended");
  assert.equal(measured.actual,1);
  assert.ok(measured.elapsedMs>=500);
  assert.match(measured.observedAt,/Z$/);
  for(const review of [observed.review,...observed.recoveryReviews]){
    assert.equal(review.claimedResult,"PASS");
    assert.equal(review.parentMatched,true);
    assert.equal(review.parentClean,true);
    assert.equal(review.rehearsalSnapshots.completeness,"SUPPORTED_SUBSET");
  }
  for (const review of [observed.review,...observed.recoveryReviews]) {
    const m5 = await reviewM5Workspace(root,"persistivo.json","draft.json",review.runId,false,"recovery.json");
    assert.equal(m5.report.engine,"postgresql");
    assert.equal(m5.report.cleanup,"CLEANED");
    assert.ok(m5.report.assertions.length>0);
    assert.ok(m5.report.observations.length>0);
    assert.equal(importM5Report(m5).release,"INCONCLUSIVE");
    assert.doesNotMatch(formatM5Report(m5,"json"),/CREATE TABLE|ALTER TABLE|INSERT INTO/);
  }
  phases.length=0;
  const independent=await executeIndependentWorkspace(options);
  assert.equal(independent.report.result,"PASS",JSON.stringify(independent));
  assert.equal(independent.evidenceBound,true);
  assert.equal(independent.evidencePersisted,true);
  assert.equal(independent.child.parentClean,true);
  assert.equal(independent.child.snapshotsMatch,true);
  assert.equal(independent.child.rehearsalSnapshots.completeness,"SUPPORTED_SUBSET");
  assert.deepEqual(phases,["provision","execute","execute"]);
  const restoreReport=await reviewM5Workspace(root,"persistivo.json","draft.json",independent.child.runId,true);
  assert.equal(restoreReport.report.recovery,"VERIFIED");
  assert.equal(restoreReport.report.cleanup,"CLEANED");
  assert.equal(importM5Report(restoreReport).release,"INCONCLUSIVE");
  assert.equal(await readFile(join(root,"migrations","001_initial.sql"),"utf8"),migration);
  assert.equal(await readFile(join(root,"migrations","002_change.sql"),"utf8"),change);
  const digest=(v)=>createHash("sha256").update(v).digest("hex");
  const pgFields=[{name:"id",type:"integer"},{name:"amount",type:"decimal-2"}];
  const preserve=projection("preserved",pgFields,[[1,"10.01"]]);
  const nulls=(id,expected)=>({id,kind:"null-count",table:"orders",column:"currency",expected});
  const policy={schemaVersion:1,independentRestore:true,checkpoints:[
    {id:"expanded",stage:"up",after:3,checks:[nulls("missing",1)]},
    {id:"coexist",stage:"up",after:4,checks:[nulls("filled",0)]},
    {id:"backfill",stage:"up",after:5,checks:[nulls("repeated",0)]},
    {id:"contract",stage:"up",after:6,checks:[
      projection("legacy",pgFields,[[1,"10.01"]]),
      projection("modern",[{name:"id",type:"integer"},{name:"currency",type:"integer"}],[[1,1]])
    ]}
  ],idempotence:{first:"coexist",second:"backfill"},expandContract:{
    expand:"expanded",coexist:"coexist",backfill:"backfill",contract:"contract",legacy:["legacy"],modern:["modern"],windowSeconds:300,retireLegacy:true
  }};
  const sql=[
    "CREATE TABLE orders (id integer PRIMARY KEY, amount numeric(14,2));",
    "INSERT INTO orders (id,amount) VALUES (1,10.01);",
    "ALTER TABLE orders ADD COLUMN currency integer;",
    "UPDATE orders SET currency=1 WHERE currency IS NULL;",
    "UPDATE orders SET currency=1 WHERE currency IS NULL;",
    "ALTER TABLE orders ADD COLUMN future integer;",
    "ALTER TABLE orders DROP COLUMN future;"
  ];
  await mkdir(join(root,"phases"));
  await writeFile(join(root,"phases","001_initial.sql"),sql.join("\n"));
  const phaseProject={schemaVersion:1,engine:"postgresql",version,directory:"phases",mode:"offline",integrity:{
    schemaVersion:1,up:[count("rows",1),preserve,lock,{id:"exact_total",kind:"exact-aggregate",table:"orders",column:"amount",aggregate:"sum",precision:"decimal-2",value:"10.01",nulls:"reject",expected:0}],policy
  }};
  await writeFile(join(root,"phases.json"),JSON.stringify(phaseProject));
  const phaseOptions={...options,project:"phases.json"};
  const phased=await executeOwnedWorkspace(phaseOptions);
  assert.equal(phased.report.result,"PASS",JSON.stringify(phased));
  assert.equal(phased.evidenceBound,true);
  assert.equal(phased.review.m4Checks.find(c=>c.id==="m4_idempotence_backfill").actual,0);
  assert.equal(phased.review.m4Checks.find(c=>c.id==="legacy").actual,0);
  assert.equal(phased.review.m4Checks.find(c=>c.id==="modern").actual,0);
  const negative=structuredClone(phaseProject);
  negative.integrity.policy.checkpoints[1].checks[0].expected=1;
  await writeFile(join(root,"negative.json"),JSON.stringify(negative));
  const failed=await executeOwnedWorkspace({...options,project:"negative.json"});
  assert.equal(failed.report.result,"FAIL",JSON.stringify(failed));
  assert.equal(failed.report.cleanup,"CLEANED");
  assert.equal(failed.report.workspaceResult.execution.potentialPartialEffect,true);
  const failedM5=await reviewM5Workspace(root,"negative.json","draft.json",failed.review.runId,false);
  assert.equal(failedM5.report.outcome,"FAIL");
  assert.ok(failedM5.report.assertions.some(a=>a.verdict==="FAIL"));
  const spec=failed.report.workspaceResult;
  assert.equal(spec.checks.some(c=>c.id==="repeated"),false);
  await mkdir(join(root,"compensation"));
  await writeFile(join(root,"compensation","001_initial.sql"),[...sql.slice(0,4),"UPDATE orders SET currency=2 WHERE id=1;"].join("\n"));
  const priorEvidence=await readFile(join(root,"workspace-evidence-"+failed.parentRunId+".json"));
  const recoveryProject={schemaVersion:1,engine:"postgresql",version,directory:"compensation",mode:"offline",integrity:{
    schemaVersion:1,up:[preserve,projection("corrected",[{name:"id",type:"integer"},{name:"currency",type:"integer"}],[[1,2]])],
    policy:{schemaVersion:1,independentRestore:true,checkpoints:[{id:"prior",stage:"up",after:4,checks:[projection("prior_data",pgFields,[[1,"10.01"]])]}]},
    compensation:{project:"negative.json",runId:spec.runId,parentRunId:failed.parentRunId,sourceSha256:digest(await readFile(join(root,"negative.json"))),planSha256:spec.planSha256,evidenceSha256:digest(priorEvidence),checkpoint:"prior",snapshotSha256:failed.review.rehearsalSnapshots.comparableSha256}
  }};
  await writeFile(join(root,"compensate.json"),JSON.stringify(recoveryProject));
  const compensated=await executeOwnedWorkspace({...options,project:"compensate.json"});
  assert.equal(compensated.report.result,"PASS",JSON.stringify(compensated));
  assert.equal(compensated.review.m4Checks.find(c=>c.id==="m4_compensation_baseline").actual,0);
  const unbound=structuredClone(recoveryProject);unbound.integrity.compensation.evidenceSha256="0".repeat(64);
  await writeFile(join(root,"unbound.json"),JSON.stringify(unbound));
  await assert.rejects(executeOwnedWorkspace({...options,project:"unbound.json"}),/M4_PG_COMPENSATION/);
  for(const fault of backupFaults){
    const damaged=structuredClone(phaseProject);damaged.integrity.policy.backupFault=fault;
    await writeFile(join(root,"fault.json"),JSON.stringify(damaged));
    const failedRestore=await executeIndependentWorkspace({...options,project:"fault.json"});
    assert.equal(failedRestore.report.result,"FAIL",JSON.stringify(failedRestore));
    assert.equal(failedRestore.report.cleanup.origin,"CLEANED");
    assert.equal(failedRestore.report.cleanup.destination,"CLEANED");
  }
  let cancelled=false;
  const interrupted=await executeOwnedWorkspace({...phaseOptions,cancelled:()=>cancelled,observer:event=>{
    if(event.checkpoint==="m4:up:intent:contended")cancelled=true;
  }});
  assert.equal(cancelled,true);
  assert.notEqual(interrupted.report.result,"PASS");
  assert.equal(interrupted.report.cleanup,"CLEANED");
  for(const mode of ["disconnect","timeout"]){
    const interrupted=structuredClone(phaseProject);
    interrupted.integrity.policy.executionFault={stage:"up",ordinal:4,mode};
    await writeFile(join(root,"interrupted.json"),JSON.stringify(interrupted));
    const result=await executeOwnedWorkspace({...options,project:"interrupted.json"});
    assert.equal(result.report.result,"INCONCLUSIVE",mode+": "+JSON.stringify(result));
    assert.equal(result.report.cleanup,"CLEANED");
    assert.equal(result.report.workspaceResult.execution.potentialPartialEffect,true);
  }
  let waiting=false,cancelWait=false;
  const duringLock=await executeOwnedWorkspace({...phaseOptions,cancelled:()=>cancelWait,observer:event=>{
    if(event.checkpoint==="lock:waiting:contended"){waiting=true;setTimeout(()=>cancelWait=true,100);}
  }});
  assert.equal(waiting,true);assert.equal(cancelWait,true);
  assert.notEqual(duringLock.report.result,"PASS");assert.equal(duringLock.report.cleanup,"CLEANED");
  complete=true;
  console.log("M4_POSTGRESQL_WORKSPACE_REAL=PASS");
  console.log("M5_POSTGRESQL_WORKSPACE_REAL=PASS");
}finally{
  if(complete)await rm(root,{recursive:true,force:true});
  else console.error("RECOVERY_PROJECT_PRESERVED="+root);
}
