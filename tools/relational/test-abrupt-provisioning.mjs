// Explicit Linux-only Docker regression. Uses only fresh synthetic containers.
// Preserve the private receipt and project on failure for operator recovery.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, realpath, writeFile, readFile, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { recoverRelationalOwnership } from "../../dist/packages/adapters/src/relational-ownership.js";
import { recoverOwnedWorkspace } from "../../dist/packages/adapters/src/workspace-owned-recovery.js";
import { reviewRelationalJournal } from "../../dist/packages/adapters/src/relational-journal.js";
import { readRuntimeJournal } from "../../dist/packages/adapters/src/runtime-journal-store.js";
const [engine, version, digest] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.ok(["postgresql", "mysql", "mariadb"].includes(engine));
assert.match(version ?? "", /^[0-9]+[.][0-9]+(?:[.][0-9]+)?$/);
assert.match(digest, /^sha256:[a-f0-9]{64}$/);
const root = await mkdtemp(join(await realpath(tmpdir()), "persistivo-real-crash-"));
const pg = engine === "postgresql";
const file = pg ? "draft.json" : "plan.json";
const col = {name:"id",type:"integer",nullable:false,primary:true};
const uri = name => new URL("../../dist/packages/adapters/src/"+name+".js", import.meta.url).href;
let finished = false;
try {
  if (pg) {
    const fixture = JSON.parse(await readFile(new URL("../../fixtures/rehearsal-draft.json", import.meta.url),"utf8"));
    fixture.engine.version = version;
    fixture.imageDigest = digest;
    await writeFile(join(root,file),JSON.stringify(fixture));
  } else {
    await writeFile(join(root,file),JSON.stringify({schemaVersion:1,engine,version,
      setup:[{kind:"create-table",table:"orders",columns:[col]}],
      up:[{kind:"insert",table:"orders",columns:["id"],values:[1]}],down:[],forward:[],
      beforeChecks:[{id:"before",kind:"count",table:"orders",expected:0}],
      afterChecks:[{id:"after",kind:"count",table:"orders",expected:1}]}));
  }
  const child = pg ? `
    import {loadRuntimeConfig} from ${JSON.stringify(uri("runtime-preflight"))};
    import {createRuntimeJournal} from ${JSON.stringify(uri("runtime-journal-store"))};
    import {ownershipRecorder} from ${JSON.stringify(uri("workspace-owned-recovery"))};
    import {withOwnedRun} from ${JSON.stringify(uri("owned-run"))};
    import {withLocalDocker} from ${JSON.stringify(uri("docker-local"))};
    import {qualifyRuntime} from ${JSON.stringify(uri("runtime-qualification"))};
    const [root,file]=process.argv.slice(1);
    await withOwnedRun(root,async()=>{
      const {config,configSha256}=await loadRuntimeConfig(root,file);
      const j=await createRuntimeJournal(root);
      const receipt=await ownershipRecorder(root,j.runId,configSha256);
      await withLocalDocker(run=>qualifyRuntime(run,config,configSha256,async r=>{
        if(r.phase==="execute")process.exit(77);
        return true;
      },{current:async()=>true,cancelled:()=>false},undefined,j.append,undefined,undefined,undefined,receipt));
    });
  ` : `
    import {rehearseServer} from ${JSON.stringify(uri("server-runtime"))};
    const [root,file,digest]=process.argv.slice(1);
    await rehearseServer(root,file,digest,async r=>{
      if(r.phase==="execute")process.exit(77);
      return true;
    });
  `;
  const run = promisify(execFile);
  await assert.rejects(run(process.execPath,["--input-type=module","-e",child,root,file,digest],{timeout:180000}),e=>e.code===77);
  const prefix = pg ? "runtime" : "relational";
  const ids = new Set((await readdir(root)).map(n=>new RegExp("^"+prefix+"-([a-f0-9]{32})-[0-9]{3}[.]json$").exec(n)?.[1]).filter(Boolean));
  assert.equal(ids.size,1);
  const [runId] = ids;
  const journal = await (pg?readRuntimeJournal:reviewRelationalJournal)(root,runId);
  assert.ok(journal.residual);
  const recover = async approved => {
    let challenges=0;
    const approve=async review=>{challenges++;assert.match(review.digest,/^[a-f0-9]{64}$/);return approved;};
    const result=pg?await recoverOwnedWorkspace({root,draft:file,runId,side:"runtime",current:()=>true,cancelled:()=>false,approve}):await recoverRelationalOwnership({root,file,runId,current:()=>true,signal:new AbortController().signal,approve});
    assert.equal(challenges,1);
    return result;
  };
  await assert.rejects(recover(false),/DENIED|NOT_APPROVED/);
  const result=await recover(true);
  assert.equal(result.outcome,"CLEANED");
  assert.equal(result.resumeAuthorized,false);
  if(!pg)assert.equal(result.removed,2);
  const after=await (pg?readRuntimeJournal:reviewRelationalJournal)(root,runId);
  assert.equal(after.chainSha256,journal.chainSha256);
  finished=true;
  console.log(JSON.stringify({engine,version,runId,abruptProvisioning:"PASS",freshApproval:"PASS",cleanup:result.outcome}));
} finally {
  if(finished)await rm(root,{recursive:true,force:true});
  else console.error("RECOVERY_PROJECT_PRESERVED="+root);
}
