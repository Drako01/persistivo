import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm,readdir,realpath} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {rehearseSqlite} from "../dist/packages/adapters/src/sqlite-runtime.js";
import {reviewRelationalJournal} from "../dist/packages/adapters/src/relational-journal.js";
const db=new DatabaseSync(":memory:");
const version=db.prepare("SELECT sqlite_version() AS version").get().version;db.close();
const field=(name,type="integer",nullable=false,primary=false)=>({name,type,nullable,primary});
function plan(){
  const add={kind:"add-column",table:"orders",column:field("currency","text",true)};
  const fill={kind:"backfill-null",table:"orders",column:"currency",value:"ARS"};
  return {schemaVersion:1,engine:"sqlite",version,
   setup:[{kind:"create-table",table:"orders",columns:[field("id","integer",false,true),field("amount")]},{kind:"insert",table:"orders",columns:["id","amount"],values:[1,10]}],
   up:[add,fill],down:[{kind:"drop-column",table:"orders",column:"currency"}],forward:[add,fill],
   beforeChecks:[{id:"rows",kind:"count",table:"orders",expected:1},{id:"sum",kind:"sum",table:"orders",column:"amount",expected:10}],
   afterChecks:[{id:"rows",kind:"count",table:"orders",expected:1},{id:"nulls",kind:"null-count",table:"orders",column:"currency",expected:0},{id:"sum",kind:"sum",table:"orders",column:"amount",expected:10}]};
}
async function root(){return mkdtemp(join(await realpath(tmpdir()),"persistivo-sqlite-runtime-"));}
test("real SQLite rehearses up/down/forward, independently restores, journals and cleans owned resources",async()=>{
 const dir=await root();
 try{
  await writeFile(join(dir,"plan.json"),JSON.stringify(plan()));
  await writeFile(join(dir,"unrelated.txt"),"keep");
  const approvals=[];
  const report=await rehearseSqlite(dir,"plan.json",async r=>{approvals.push(r);return true;});
  assert.equal(report.result,"PASS",JSON.stringify(report));
  assert.equal(report.backupVerified,true);
  assert.equal(report.cleanup,"CLEANED");
  assert.equal(report.journalPersisted,true);
  assert.deepEqual(approvals.map(r=>r.phase),["provision","execute"]);
  assert.deepEqual(report.stages.map(s=>s.stage),["setup","up","down","forward"]);
  assert.equal(report.stages[0].snapshot.schemaSha256,report.stages[2].snapshot.schemaSha256);
  assert.equal(report.stages[1].snapshot.dataSha256,report.stages[3].snapshot.dataSha256);
  const review=await reviewRelationalJournal(dir,report.runId);
  assert.equal(review.terminal,true);
  assert.equal(review.pending,false);
  assert.equal(review.resumeAllowed,false);
  assert.equal(review.release,"INCONCLUSIVE");
  assert.ok((await readdir(dir)).includes("unrelated.txt"));
  assert.ok(!(await readdir(dir)).some(n=>n.startsWith(".persistivo-sqlite-")));
 }finally{await rm(dir,{recursive:true,force:true});}
});
test("real SQLite rolls back DDL and DML after an invariant fails",async()=>{
 const dir=await root();
 try{
  const p=plan();p.afterChecks[0].expected=2;
  await writeFile(join(dir,"plan.json"),JSON.stringify(p));
  const report=await rehearseSqlite(dir,"plan.json",async()=>true);
  assert.equal(report.result,"FAIL",JSON.stringify(report));
  assert.equal(report.stages[1].rollbackVerified,true);
  assert.equal(report.stages.length,2);
  assert.equal(report.backupVerified,false);
  assert.equal(report.cleanup,"CLEANED");
 }finally{await rm(dir,{recursive:true,force:true});}
});
test("source change after approval blocks mutation, rejected approval never provisions",async()=>{
 const dir=await root();
 try{
  const file=join(dir,"plan.json");await writeFile(file,JSON.stringify(plan()));
  const denied=await rehearseSqlite(dir,"plan.json",async()=>false);
  assert.equal(denied.result,"BLOCKED");
  assert.equal(denied.cleanup,"NOT_REQUIRED");
  const changed=await rehearseSqlite(dir,"plan.json",async()=>{await writeFile(file,JSON.stringify(plan())+" ");return true;});
  assert.equal(changed.result,"BLOCKED");
  assert.equal(changed.stages.length,0);
  assert.ok(!(await readdir(dir)).some(n=>n.startsWith(".persistivo-sqlite-")));
 }finally{await rm(dir,{recursive:true,force:true});}
});
