// Explicit synthetic qualification: no source DB, registry access, or image pull.
import assert from "node:assert/strict";
import { realpath, mkdtemp, writeFile, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rehearseSqlServerFixture, rehearseSqlServerFixtureIndependent } from "../../dist/packages/adapters/src/m9-sqlserver-runtime.js";

const [version, digest, approval, ...rest] = process.argv.slice(2);
if (!/^16\.0\.\d{1,6}\.\d{1,5}$/.test(version ?? "") ||
    !/^sha256:[a-f0-9]{64}$/.test(digest ?? "") ||
    approval !== "--accept-developer-license-and-approve-synthetic" || rest.length)
  throw Error("Usage: test-m9-mssql-real VERSION IMAGE_DIGEST --accept-developer-license-and-approve-synthetic");
const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-m9-mssql-")));
console.log("M9_SQLSERVER_EVIDENCE_DIR=" + root);
const plan = { schemaVersion: 1, kind: "sqlserver-synthetic-plan", version, seed: 42, rows: 12, variant: "safe", license:"developer-nonproduction" };
const approve = async (review) => {
  assert.match(review.digest, /^[a-f0-9]{64}$/);
  assert.equal(review.details.engine, "sqlserver");
  assert.equal(review.details.license, "developer-nonproduction");
  assert.ok(review.expiresAt > Date.now());
  if (review.phase === "provision") {
    assert.equal(review.details.imageDigest, digest);
    assert.equal(review.details.network, "none");
    assert.equal(review.details.syntheticOnly, true);
    assert.equal(review.details.acceptDeveloperLicense,true);
  } else {
    assert.deepEqual(review.details.phases, review.details.transfer==="destination"?["restore"]:["setup","up","down","forward"]);
    assert.match(review.details.targetSha256,/^[a-f0-9]{64}$/);
  }
  return true;
};
for (const variant of ["safe", "regressed", "same-total"]) {
  const filename = variant + ".json";
  await writeFile(join(root,filename), JSON.stringify({...plan,variant}), {flag:"wx"});
  const result = await rehearseSqlServerFixture(root,filename,digest,approve);
  console.log(JSON.stringify(result,null,2));
  assert.equal(result.cleanup,"CLEANED");
  assert.equal(result.journalPersisted,true);
  assert.equal(result.result,variant==="safe"?"PASS":"FAIL");
  assert.equal(result.stages.length,4);
  assert.equal(result.stages[2].checks.every(c=>c.result==="PASS"),variant!=="same-total");
  if (variant === "same-total") {
    for (const stage of result.stages.slice(1)) {
      assert.equal(stage.checks.find(c => c.id === "amount-sum").result, "PASS");
      assert.equal(stage.checks.find(c => c.id === "key-value-mismatch").actual, 2);
      assert.equal(stage.checks.find(c => c.id === "key-value-mismatch").result, "FAIL");
    }
  }
  if(variant==="regressed") assert.equal(result.stages[1].checks.find(c=>c.id==="missing-currency").result,"FAIL");
  const names=(await readdir(root)).filter(n=>n.startsWith("m9-mssql-"+result.runId+"-")).sort();
  assert.ok(names.length>10);
  const last=JSON.parse(await readFile(join(root,names.at(-1)),"utf8"));
  assert.equal(last.event.phase,"terminal");
  assert.equal(last.event.result,result.result);
}
const denied = await rehearseSqlServerFixture(root,"safe.json",digest,async()=>false);
assert.notEqual(denied.result,"PASS");
assert.equal(denied.cleanup,"NOT_REQUIRED");
const cancel = new AbortController();
const cancelled=await rehearseSqlServerFixture(root,"safe.json",digest,async phase=>{
  if(phase.phase==="execute") cancel.abort();
  return !cancel.signal.aborted;
},cancel.signal);
assert.notEqual(cancelled.result,"PASS");
assert.equal(cancelled.cleanup,"CLEANED");
console.log("M9_SQLSERVER_DEVELOPER_FIXTURE=PASS");
const independent=await rehearseSqlServerFixtureIndependent(root,"safe.json",digest,approve);
console.log(JSON.stringify(independent,null,2));
assert.equal(independent.result,"PASS");
assert.equal(independent.independentRestore,true);
assert.equal(independent.cleanup,"CLEANED");
assert.match(independent.archiveSha256,/^[a-f0-9]{64}$/);
assert.notEqual(independent.restoreRunId,independent.runId);
const {reviewM9Journal,reviewM9RestorePair}=await import("../../dist/packages/adapters/src/m9-journal.js");
const origin=await reviewM9Journal(root,"sqlserver",independent.runId);
const destination=await reviewM9Journal(root,"sqlserver",independent.restoreRunId);
assert.equal(origin.backupObserved,true);
assert.equal(origin.archiveSha256,destination.archiveSha256);
assert.equal(origin.targetSha256,destination.originTargetSha256);
assert.notEqual(origin.targetSha256,destination.targetSha256);
assert.equal(destination.claimedResult,"PASS");
assert.equal(destination.cleanup,"CLEANED");
const pair=await reviewM9RestorePair(root,"sqlserver",independent.runId,independent.restoreRunId,"safe.json");
assert.equal(pair.consistent,true);
assert.equal(pair.verdict,"INCONCLUSIVE");
const interrupted=new AbortController();
const partial=await rehearseSqlServerFixture(root,"safe.json",digest,approve,interrupted.signal,event=>{
  if(event.checkpoint==="statement-observed:up")interrupted.abort();
});
assert.notEqual(partial.result,"PASS");
assert.equal(partial.cleanup,"CLEANED");
const partialJournal=await reviewM9Journal(root,"sqlserver",partial.runId,"safe.json");
assert.equal(partialJournal.cancelled,true);
assert.ok(partialJournal.trace.some(e=>e.phase==="statement-observed"&&e.stage==="up"));
assert.ok(!partialJournal.trace.some(e=>e.stage==="down"));
console.log("M9_SQLSERVER_INDEPENDENT_RESTORE=PASS");

const { testM9CrashRecovery } = await import("./test-m9-crash-recovery.mjs");
await testM9CrashRecovery("sqlserver", plan, digest, approval);
