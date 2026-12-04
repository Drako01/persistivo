// End-to-end production service, explicit synthetic test consent, local Docker only.
import assert from "node:assert/strict";
import { mkdtemp, realpath, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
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
  phases.length=0;
  const independent=await executeIndependentWorkspace(options);
  assert.equal(independent.report.result,"PASS",JSON.stringify(independent));
  assert.equal(independent.evidenceBound,true);
  assert.equal(independent.evidencePersisted,true);
  assert.equal(independent.child.parentClean,true);
  assert.equal(independent.child.snapshotsMatch,true);
  assert.equal(independent.child.rehearsalSnapshots.completeness,"SUPPORTED_SUBSET");
  assert.deepEqual(phases,["provision","execute","execute"]);
  assert.equal(await readFile(join(root,"migrations","001_initial.sql"),"utf8"),migration);
  assert.equal(await readFile(join(root,"migrations","002_change.sql"),"utf8"),change);
  complete=true;
  console.log("M4_POSTGRESQL_WORKSPACE_REAL=PASS");
}finally{
  if(complete)await rm(root,{recursive:true,force:true});
  else console.error("RECOVERY_PROJECT_PRESERVED="+root);
}
