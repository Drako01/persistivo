// Explicit real Docker integration. Test-only fault injection: the actual create
// succeeds, but the child exits before its response can reach the runtime.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, realpath, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recoverOwnedWorkspace } from "../../dist/packages/adapters/src/workspace-owned-recovery.js";
import { recoverRelationalOwnership } from "../../dist/packages/adapters/src/relational-ownership.js";
import { reviewRelationalJournal } from "../../dist/packages/adapters/src/relational-journal.js";
import { readRuntimeJournal } from "../../dist/packages/adapters/src/runtime-journal-store.js";
import { readIndependentJournal } from "../../dist/packages/adapters/src/independent-journal-store.js";
import { reviewCleanupAttempt } from "../../dist/packages/adapters/src/cleanup-attempt.js";
import { withLocalDocker } from "../../dist/packages/adapters/src/docker-local.js";

const [engine, version, imageDigest, mode = "first"] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.ok(["postgresql","mysql","mariadb"].includes(engine));
assert.match(version ?? "", /^[0-9]+[.][0-9]+(?:[.][0-9]+)?$/);
assert.match(imageDigest ?? "", /^sha256:[a-f0-9]{64}$/);
assert.ok(["first","second"].includes(mode));
const root = await mkdtemp(join(await realpath(tmpdir()),"persistivo-lost-create-"));
const pg = engine === "postgresql", independent = pg && mode === "second";
const file = pg ? "draft.json" : "plan.json";
const prefix = pg ? independent ? "independent" : "runtime" : "relational";
const run = promisify(execFile);
const uri = (name, pkg = "adapters") => new URL("../../dist/packages/"+pkg+"/src/"+name+".js",import.meta.url).href;
let complete = false;
try {
  if (pg) {
    const config=JSON.parse(await readFile(new URL("../../fixtures/rehearsal-draft.json",import.meta.url),"utf8"));
    config.engine.version=version;
    config.imageDigest=imageDigest;
    await writeFile(join(root,file),JSON.stringify(config));
  } else {
    await writeFile(join(root,file),JSON.stringify({
      schemaVersion:1,engine,version,
      setup:[{kind:"create-table",table:"orders",columns:[{name:"id",type:"integer",nullable:false,primary:true}]}],
      up:[{kind:"insert",table:"orders",columns:["id"],values:[1]}],
      down:[],forward:[],
      beforeChecks:[{id:"before",kind:"count",table:"orders",expected:0}],
      afterChecks:[{id:"after",kind:"count",table:"orders",expected:1}],
    }));
  }
  // The child logs the created exact ID only for negative assertions. Recovery
  // itself never receives the ID and must resolve it from its private receipt.
  const common = `
    import {withLocalDocker} from ${JSON.stringify(uri("docker-local"))};
    import {withOwnedRun} from ${JSON.stringify(uri("owned-run"))};
    import {writeFileSync} from "node:fs";
    import {join} from "node:path";
    const [root,file,digest,mode]=process.argv.slice(1);
    const cut=mode==="second"?2:1;
    let creates=0;
    const loseReply=run=>async(args,...rest)=>{
      const result=await run(args,...rest);
      if(args[0]==="container"&&args[1]==="create"){
        const id=result.trim();
        if(!/^[a-f0-9]{64}$/.test(id))throw Error("BAD_CREATE");
        creates++;
        writeFileSync(join(root,"test-created-"+creates+".txt"),id,{flag:"wx"});
        if(creates===cut)process.exit(77);
      }
      return result;
    };
  `;
  const pgChild = `
    import {loadRuntimeConfig} from ${JSON.stringify(uri("runtime-preflight"))};
    import {ownershipRecorder} from ${JSON.stringify(uri("workspace-owned-recovery"))};
    import {createRuntimeJournal} from ${JSON.stringify(uri("runtime-journal-store"))};
    import {createIndependentJournal} from ${JSON.stringify(uri("independent-journal-store"))};
    import {qualifyRuntime} from ${JSON.stringify(uri("runtime-qualification"))};
    import {qualifyIndependentRecovery} from ${JSON.stringify(uri("independent-recovery"))};
    await withOwnedRun(root,async()=>{
      const {config,configSha256}=await loadRuntimeConfig(root,file);
      const j=await (mode==="second"?createIndependentJournal:createRuntimeJournal)(root);
      const receipt=await ownershipRecorder(root,j.runId,configSha256);
      const guard={current:async()=>true,cancelled:()=>false};
      await withLocalDocker(run=>mode==="second"
        ?qualifyIndependentRecovery(loseReply(run),config,configSha256,async()=>true,guard,j.append,undefined,undefined,receipt)
        :qualifyRuntime(loseReply(run),config,configSha256,async()=>true,guard,undefined,j.append,undefined,undefined,undefined,receipt));
    });
  `;
  // MySQL and MariaDB use the same production provisioning boundary, actual
  // official image policy and private receipt functions as rehearseServer.
  const serverChild = `
    import {randomBytes} from "node:crypto";
    import {readLocalJson} from ${JSON.stringify(uri("local-file"))};
    import {hash,daemonObservation} from ${JSON.stringify(uri("runtime-preflight"))};
    import {compileRelationalPlan} from ${JSON.stringify(uri("relational-plan","core"))};
    import {serverPolicy,inspectServerImage,serverCreateArgs,verifyServerTarget} from ${JSON.stringify(uri("server-runtime-policy","core"))};
    import {createRelationalJournal} from ${JSON.stringify(uri("relational-journal"))};
    import {recordRelationalServerIntent,recordRelationalProvision} from ${JSON.stringify(uri("relational-ownership"))};
    import {provisionOwnedTarget} from ${JSON.stringify(uri("provision-owned-target"))};
    await withOwnedRun(root,async()=>{
      const source=await readLocalJson(root,file),plan=compileRelationalPlan(source.value),p=serverPolicy(plan,digest);
      const sourceSha256=hash(source.bytes),planSha256=hash(JSON.stringify({sourceSha256,plan,image:p.image}));
      const j=await createRelationalJournal(root,p.family,planSha256);
      await j.append({stage:"provision",phase:"start",targetSha256:null,statementSha256:null,result:null});
      await withLocalDocker(async run=>{
        const daemon=await daemonObservation(run);
        if(!daemon.ready)throw Error("DAEMON_UNQUALIFIED");
        const imageId=inspectServerImage(JSON.parse(await run(["image","inspect",p.image],10000)),p);
        const targets=[];
        const call=loseReply(run);
        for(let i=0;i<cut;i++){
          const nonce=randomBytes(16).toString("hex"),args=serverCreateArgs(p,imageId,nonce);
          const base={stage:"provision",targetSha256:null,statementSha256:hash(JSON.stringify(args))};
          const scope={kind:"server",daemonSha256:hash(daemon.id),imageDigest:digest,targets};
          await j.append({...base,phase:"provision-intent",result:null});
          await provisionOwnedTarget({
            imageId,nonce,
            intent:()=>recordRelationalServerIntent(root,j.runId,sourceSha256,planSha256,{...scope,pending:{imageId,nonce}}),
            current:async()=>{
              const latest=await daemonObservation(run);
              if(!latest.ready||latest.id!==daemon.id)throw Error("DAEMON_CHANGED");
              if(inspectServerImage(JSON.parse(await run(["image","inspect",p.image],10000)),p)!==imageId)throw Error("IMAGE_CHANGED");
            },
            create:()=>call(args,15000),
            observed:t=>targets.push(t),
            verify:async t=>{if(verifyServerTarget(JSON.parse(await run(["container","inspect",t.id],10000)),t,p)!==false)throw Error("TARGET_STATE");},
            receipt:()=>recordRelationalProvision(root,j.runId,sourceSha256,planSha256,scope),
          });
          await j.append({...base,phase:"provision-result",result:"OK"});
        }
      });
    });
  `;
  await assert.rejects(run(process.execPath,["--input-type=module","-e",common+(pg?pgChild:serverChild),root,file,imageDigest,mode],{timeout:180000}),e=>e.code===77);
  const ids=new Set((await readdir(root)).map(n=>new RegExp("^"+prefix+"-([a-f0-9]{32})-[0-9]{3}[.]json$").exec(n)?.[1]).filter(Boolean));
  assert.equal(ids.size,1);
  const [runId]=ids;
  const targets=await Promise.all(Array.from({length:mode==="second"?2:1},(_,i)=>readFile(join(root,"test-created-"+(i+1)+".txt"),"utf8")));
  const read = pg ? independent ? readIndependentJournal : readRuntimeJournal : reviewRelationalJournal;
  const original=await read(root,runId);
  if(independent)assert.ok(original.originResidual&&original.destinationResidual);
  else assert.equal(original.residual,true);
  const present=async id=>withLocalDocker(async run=>(await run(["container","ls","-aq","--no-trunc","--filter","id="+id],5000)).trim()===id);
  for(const id of targets)assert.equal(await present(id),true);
  const sides=pg?(independent?["destination","origin"]:["runtime"]):[null];
  for(const side of sides){
    const recover=async allowed=>{
      let approvals=0;
      const approve=async review=>{approvals++;assert.match(review.digest,/^[a-f0-9]{64}$/);return allowed;};
      const result=pg?await recoverOwnedWorkspace({root,draft:file,runId,side,current:()=>true,cancelled:()=>false,approve})
        :await recoverRelationalOwnership({root,file,runId,current:()=>true,signal:new AbortController().signal,approve});
      assert.equal(approvals,1);
      return result;
    };
    await assert.rejects(recover(false),/DENIED|NOT_APPROVED/);
    assert.equal(await present(targets[side==="origin"?0:targets.length-1]),true);
    const report=await recover(true);
    assert.equal(report.resumeAuthorized,false);
    assert.equal(report.outcome,pg?"CLEANED":"PARTIAL");
    const attempt=await reviewCleanupAttempt(root,runId,report.cleanupAttemptId);
    assert.equal(attempt.completed,true);
    assert.equal(attempt.cleanupAuthorized,false);
    assert.equal(attempt.chainSha256,report.cleanupChainSha256);
  }
  for(const id of targets)assert.equal(await present(id),false);
  assert.equal((await read(root,runId)).chainSha256,original.chainSha256);
  complete=true;
  console.log(JSON.stringify({engine,version,mode,lostCreateReply:"PASS",freshConsent:"PASS",removed:targets.length,release:"INCONCLUSIVE"}));
} finally {
  if(complete)await rm(root,{recursive:true,force:true});
  else console.error("RECOVERY_PROJECT_PRESERVED="+root);
}
