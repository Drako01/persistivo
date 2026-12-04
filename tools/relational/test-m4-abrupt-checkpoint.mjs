// Linux owner qualification. Only fresh owned fixtures; no replay.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, realpath, writeFile, readFile, rm, readdir, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { m4Plan } from "../../tests/m4-real-fixture.mjs";
import { reviewRelationalJournal } from "../../dist/packages/adapters/src/relational-journal.js";
import { readRuntimeJournal } from "../../dist/packages/adapters/src/runtime-journal-store.js";
import { recoverRelationalOwnership } from "../../dist/packages/adapters/src/relational-ownership.js";
import { recoverOwnedWorkspace } from "../../dist/packages/adapters/src/workspace-owned-recovery.js";

const [engine, version, image] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0);
assert.ok(["sqlite", "postgresql", "mysql", "mariadb"].includes(engine));
if(engine!=="sqlite")assert.match(image??"",/^sha256:[a-f0-9]{64}$/);
const pg=engine==="postgresql", sqlite=engine==="sqlite";
const root=await mkdtemp(join(await realpath(tmpdir()),"persistivo-m4-abrupt-"));
const uri=(name)=>new URL("../../dist/packages/adapters/src/"+name+".js",import.meta.url).href;
let finished=false;
try {
  await writeFile(join(root,"unrelated.txt"),"preserve");
  if(pg) {
    await mkdir(join(root,"migrations"));
    await writeFile(join(root,"migrations","001_initial.sql"),
      "CREATE TABLE orders (id integer PRIMARY KEY); INSERT INTO orders (id) VALUES (1); ALTER TABLE orders ADD COLUMN ref integer;");
    await writeFile(join(root,"persistivo.json"),JSON.stringify({schemaVersion:1,engine,version,directory:"migrations",mode:"offline",integrity:{
      schemaVersion:1,up:[{id:"rows",kind:"count",table:"orders",expected:1}],
      policy:{schemaVersion:1,independentRestore:true,checkpoints:[{id:"durable",stage:"up",after:2,checks:[{id:"pre_rows",kind:"count",table:"orders",expected:1}]}]}
    }}));
    const draft=JSON.parse(await readFile(new URL("../../fixtures/rehearsal-draft.json",import.meta.url),"utf8"));
    draft.engine.version=version;draft.imageDigest=image;draft.budgets.runSeconds=600;
    await writeFile(join(root,"draft.json"),JSON.stringify(draft));
  } else {
    const db=sqlite?new DatabaseSync(":memory:"):null;
    const v=db?db.prepare("SELECT sqlite_version() AS version").get().version:version;
    db?.close();
    const plan=m4Plan(engine,v);
    // Crash before the first up mutation, after setup committed and the
    // next assertion intent was persisted. No unrecorded hot journal.
    plan.journalMode="delete";
    if(!sqlite)delete plan.journalMode;
    await writeFile(join(root,"plan.json"),JSON.stringify(plan));
  }
  const code=pg?
    `import {executeOwnedWorkspace} from ${JSON.stringify(uri("workspace-execution-service"))};
      await executeOwnedWorkspace({root:process.argv[1],project:"persistivo.json",draft:"draft.json",current:()=>true,cancelled:()=>false,approve:async()=>true,
        observer:event=>{if(event.checkpoint==="m4:up:intent:pre_rows")process.kill(process.pid,"SIGKILL");}});`:
    `import {rehearseRelational} from ${JSON.stringify(uri("relational-service"))};
      await rehearseRelational(process.argv[1],"plan.json",process.argv[2]||undefined,async()=>true,undefined,
        event=>{if(event.checkpoint==="up:intent:pre_rows")process.kill(process.pid,"SIGKILL");});`;
  await assert.rejects(promisify(execFile)(process.execPath,["--input-type=module","-e",code,root,image??""],{timeout:240000}),error=>error.signal==="SIGKILL"&&!error.killed);
  const names=await readdir(root),prefix=pg?"runtime":"relational";
  const ids=new Set(names.map(n=>new RegExp("^"+prefix+"-([a-f0-9]{32})-[0-9]{3}[.]json$").exec(n)?.[1]).filter(Boolean));
  assert.equal(ids.size,1);
  const [runId]=ids;
  const read=pg?readRuntimeJournal:reviewRelationalJournal;
  const before=await read(root,runId);
  assert.equal(before.residual,true);
  if(pg) {
    assert.equal(before.interrupted,true);
    assert.ok(names.some(n=>/^m4-workspace-check-[a-f0-9]{32}-pre_rows-intent[.]json$/.test(n)));
    assert.ok(!names.some(n=>/^m4-workspace-check-[a-f0-9]{32}-pre_rows-observed[.]json$/.test(n)));
  } else {
    assert.equal(before.pending,true);
    assert.equal(before.resumeAllowed,false);
    assert.equal(before.checkTrace.some(c=>c.id==="pre_rows"),false);
  }
  const recover=async allowed=>{
    let approvals=0;
    const approve=async review=>{approvals++;assert.match(review.digest,/^[a-f0-9]{64}$/);return allowed;};
    const result=pg?await recoverOwnedWorkspace({root,draft:"draft.json",runId,side:"runtime",current:()=>true,cancelled:()=>false,approve}):
      await recoverRelationalOwnership({root,file:"plan.json",runId,current:()=>true,signal:new AbortController().signal,approve});
    assert.equal(approvals,1);
    return result;
  };
  await assert.rejects(recover(false),/DENIED|NOT_APPROVED/);
  const cleaned=await recover(true);
  assert.equal(cleaned.outcome,"CLEANED");
  assert.equal(cleaned.resumeAuthorized,false);
  const after=await read(root,runId);
  assert.equal(after.chainSha256,before.chainSha256);
  assert.equal(await readFile(join(root,"unrelated.txt"),"utf8"),"preserve");
  finished=true;
  console.log("M4_ABRUPT_"+engine.toUpperCase()+"=PASS");
} finally {
  if(finished)await rm(root,{recursive:true,force:true});
  else console.error("RECOVERY_PROJECT_PRESERVED="+root);
}
