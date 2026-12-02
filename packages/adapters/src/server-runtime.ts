import {createHash,randomBytes} from "node:crypto";
import {compileRelationalPlan,type CompiledCheck,type CompiledStatement} from "../../core/src/relational-plan.js";
import {serverPolicy,inspectServerImage,serverCreateArgs,verifyServerTarget,serverClientArgs,verifyServerProfile,verifyServerLive} from "../../core/src/server-runtime-policy.js";
import {ownsContainer,type OwnedTarget} from "../../core/src/docker-inspection.js";
import {withLocalDocker,type DockerCommand} from "./docker-local.js";
import {daemonObservation} from "./runtime-preflight.js";
import {ownedServerSnapshot} from "./server-catalog.js";
import {readLocalJson} from "./local-file.js";
import {rootGuard} from "./runtime-journal-store.js";
import {createRelationalJournal,type RelationalEvent} from "./relational-journal.js";
import type {Approve} from "./runtime-qualification.js";
const hash=(v:string|Buffer)=>createHash("sha256").update(v).digest("hex");
const digest=(v:unknown)=>hash(JSON.stringify(v));
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
type Stage="setup"|"up"|"down"|"forward";
type Result="PASS"|"FAIL"|"BLOCKED"|"INCONCLUSIVE";
const session="SET SESSION sql_mode='STRICT_ALL_TABLES,NO_BACKSLASH_ESCAPES,NO_ENGINE_SUBSTITUTION'; SET SESSION foreign_key_checks=1; SET SESSION autocommit=1; ";
const provision="CREATE DATABASE persistivo_fixture CHARACTER SET utf8mb4 COLLATE utf8mb4_bin; CREATE USER 'persistivo_runner'@'localhost'; GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON persistivo_fixture.* TO 'persistivo_runner'@'localhost';";
export async function rehearseServer(root:string,file:string,imageDigest:string,approve:Approve,signal?:AbortSignal){
  const source=await readLocalJson(root,file,262144),plan=compileRelationalPlan(source.value),p=serverPolicy(plan,imageDigest),guard=await rootGuard(root);
  const sourceSha256=hash(source.bytes),planSha256=digest({sourceSha256,plan,image:p.image}),journal=await createRelationalJournal(guard.selected,p.family,planSha256);
  const deadline=Date.now()+180000;
  let result:Result="BLOCKED",cleanup:"NOT_REQUIRED"|"CLEANED"|"UNKNOWN"="NOT_REQUIRED",targetSha256:string|null=null,executionSha256:string|null=null,persisted=true,backupVerified=false;
  const targets:OwnedTarget[]=[];
  const stages:{stage:Stage;result:Result;acknowledged:number;implicitCommits:number;snapshot:Awaited<ReturnType<typeof ownedServerSnapshot>>|null;rollbackVerified:false}[]=[];
  const append=async(e:RelationalEvent)=>{try{await journal.append(e);}catch(err){persisted=false;throw err;}};
  const active=async()=>{if(signal?.aborted||Date.now()>=deadline)throw Error("SERVER_INTERRUPTED");await guard.verify();if(hash((await readLocalJson(guard.selected,file,262144)).bytes)!==sourceSha256)throw Error("SERVER_PLAN_CHANGED");};
  const review=async(phase:"provision"|"execute",details:unknown)=>{await active();const sha256=digest(details);if(!await approve({phase,digest:sha256,details,expiresAt:deadline}))throw Error("SERVER_APPROVAL_DENIED");await active();return sha256;};
  await append({stage:"provision",phase:"start",targetSha256:null,statementSha256:null,result:null});
  try{
    await withLocalDocker(async(run)=>{
      const daemon=await daemonObservation(run);if(!daemon.ready)throw Error("SERVER_DAEMON_BLOCKED");
      const call: DockerCommand=async(args,timeout,input)=>{await active();return run(args,Math.max(1,Math.min(timeout,deadline-Date.now())),input);};
      const inspect=async(t:OwnedTarget)=>JSON.parse(await call(["container","inspect",t.id],10000)) as unknown;
      const verify=async(t:OwnedTarget,running=true)=>{if(verifyServerTarget(await inspect(t),t,p)!==running)throw Error("SERVER_TARGET_STATE");};
      const sql=async(t:OwnedTarget,statement:string,role:"root"|"persistivo_runner"="persistivo_runner",database=true)=>{
        await verify(t);return call(serverClientArgs(p,t.id,role,database,session+statement),15000);
      };
      try{
        const imageId=inspectServerImage(JSON.parse(await call(["image","inspect",p.image],10000)),p);
        const nonces=[randomBytes(16).toString("hex"),randomBytes(16).toString("hex")];
        const commands=nonces.map(n=>serverCreateArgs(p,imageId,n));
        await review("provision",{planSha256,sourceSha256,image:p.image,imageId,daemon:daemon.id,commands,plan,scope:"owned-synthetic-only",deadline});
        for(let i=0;i<2;i++){
          cleanup="UNKNOWN";
          const id=(await call(commands[i]!,15000)).trim();
          if(!/^[a-f0-9]{64}$/.test(id))throw Error("SERVER_CREATE_ID");
          const t={id,imageId,nonce:nonces[i]!};targets.push(t);await verify(t,false);
        }
        targetSha256=digest(targets);await append({stage:"provision",phase:"target",targetSha256,statementSha256:null,result:null});
        executionSha256=await review("execute",{planSha256,targetSha256,targets,plan,cleanup:"exact-owned-containers-only",deadline});
        for(const t of targets){
          await verify(t,false);await call(["container","start",t.id],10000);
          let ready=false;
          for(let attempt=0;attempt<40&&!ready;attempt++){
            await active();await verify(t);
            try{const v=await sql(t,"SELECT VERSION(),@@skip_networking,@@local_infile,@@default_storage_engine,@@character_set_server,@@collation_server;","root",false);verifyServerProfile(v,p);ready=true;}catch{await sleep(500);}
          }
          if(!ready)throw Error("SERVER_NOT_READY");
          const interfaces=(await call(["container","exec",t.id,"ls","-1","/sys/class/net"],5000)).trim();
          const status=await call(["container","exec",t.id,"cat","/proc/self/status"],5000);
          const mountInfo=await call(["container","exec",t.id,"cat","/proc/self/mountinfo"],5000);
          const cgroup=await call(["container","exec",t.id,"cat","/sys/fs/cgroup/cpu.max","/sys/fs/cgroup/memory.max","/sys/fs/cgroup/memory.swap.max","/sys/fs/cgroup/pids.max"],5000);
          verifyServerLive(mountInfo,cgroup);
          if(interfaces!=="lo"||!/^Uid:\s+999\s+999\s+999\s+999$/m.test(status)||!/^NoNewPrivs:\s+1$/m.test(status)||!/^Seccomp:\s+2$/m.test(status)||!["CapEff","CapPrm","CapBnd","CapAmb"].every(k=>new RegExp("^"+k+":\\s+0+$","m").test(status)))throw Error("SERVER_LIVE_ISOLATION");
          await sql(t,provision,"root",false);
          if((await sql(t,"SELECT CURRENT_USER();")).trim()!=="persistivo_runner@localhost")throw Error("SERVER_ROLE_MISMATCH");
          const grants=(await sql(t,"SHOW GRANTS FOR CURRENT_USER();")).trim().split("\n");
          if(grants.length!==2||!grants.some(g=>/^GRANT USAGE ON \*\.\* TO /.test(g))||!grants.some(g=>{const match=/^GRANT ([A-Z ,]+) ON [`]?persistivo_fixture[`]?\.\* TO [`\']?persistivo_runner[`\']?@[`\']?localhost[`\']?$/.exec(g);return !!match&&match[1]!.split(", ").sort().join(",")==="ALTER,CREATE,DELETE,DROP,INDEX,INSERT,REFERENCES,SELECT,UPDATE";}))throw Error("SERVER_ROLE_GRANTS");
        }
        const origin=targets[0]!,destination=targets[1]!;
        const query=(s:string)=>sql(origin,s);
        const execute=async(stage:Stage,step:CompiledStatement)=>{
          const statementSha256=hash(step.sql),base={stage,targetSha256,statementSha256};
          await active();await append({...base,phase:"intent",result:null});
          try{await query(step.sql);await append({...base,phase:"observed",result:"OK"});}
          catch{try{await append({...base,phase:"observed",result:"UNKNOWN"});}catch{}throw Error("SERVER_STATEMENT_UNCERTAIN");}
        };
        const stage=async(name:Stage,steps:CompiledStatement[],checks:CompiledCheck[],expected?:Awaited<ReturnType<typeof ownedServerSnapshot>>)=>{
          let acknowledged=0,implicitCommits=0,snapshot:Awaited<ReturnType<typeof ownedServerSnapshot>>|null=null,stageResult:Result="INCONCLUSIVE";
          try{
            for(const step of steps){await execute(name,step);acknowledged++;if(step.durability==="implicit-commit")implicitCommits++;}
            let valid=true;
            for(const check of checks){const raw=(await query(check.sql)).trim();if(!/^-?\d+$/.test(raw)||Number(raw)!==check.expected)valid=false;}
            snapshot=await ownedServerSnapshot(query,p.family);
            stageResult=valid&&(!expected||digest(expected)===digest(snapshot))?"PASS":"FAIL";
          }finally{stages.push({stage:name,result:stageResult,acknowledged,implicitCommits,snapshot,rollbackVerified:false});}
          if(stageResult!=="PASS"){result=stageResult;throw Error("SERVER_STAGE_STOPPED");}return snapshot!;
        };
        const baseline=await stage("setup",plan.setup,plan.beforeChecks);
        const up=await stage("up",plan.up,plan.afterChecks);
        if(plan.down.length){await stage("down",plan.down,plan.beforeChecks,baseline);await stage("forward",plan.forward,plan.afterChecks,up);}
        const statementSha256=hash("owned-server-independent-logical-restore-v1"),base={stage:"backup" as const,targetSha256,statementSha256};
        await append({...base,phase:"intent",result:null});
        try{
          await verify(origin);await verify(destination);
          const dump=await call(["container","exec",origin.id,p.dump,"--no-defaults","--protocol=socket","--socket=/run/mysqld/mysqld.sock","--user=root","--single-transaction","--skip-lock-tables","--skip-comments",...(p.family==="mysql"?["--no-tablespaces","--set-gtid-purged=OFF"]:[]),"persistivo_fixture"],30000);
          if(!dump||Buffer.byteLength(dump)>524288)throw Error("SERVER_BACKUP_LIMIT");
          await verify(destination);await call(serverClientArgs(p,destination.id,"root",true),30000,dump);
          const restored=await ownedServerSnapshot(s=>sql(destination,s),p.family);
          backupVerified=digest(restored)===digest(up);
          await append({...base,phase:"observed",result:backupVerified?"OK":"FAIL"});result=backupVerified?"PASS":"FAIL";
        }catch{try{await append({...base,phase:"observed",result:"UNKNOWN"});}catch{}result="INCONCLUSIVE";}
      }finally{
        // Cleanup is independent of cancellation and never acts on imported journal identifiers.
        let clean=targets.length===2;
        for(const t of targets){
          try{
            if((await daemonObservation(run)).id!==daemon.id||!ownsContainer(JSON.parse(await run(["container","inspect",t.id],10000)),t))throw Error("SERVER_CLEANUP_OWNERSHIP");
            await run(["container","rm","-f",t.id],15000);
          }catch{clean=false;}
        }
        if(clean)cleanup="CLEANED";
      }
    });
  }catch{if(result==="BLOCKED"&&executionSha256)result="INCONCLUSIVE";}
  const outcome=():Result=>result;
  const cleanupOutcome=():"NOT_REQUIRED"|"CLEANED"|"UNKNOWN"=>cleanup;
  if(outcome()==="PASS"&&(cleanupOutcome()!=="CLEANED"||!persisted||signal?.aborted))result="INCONCLUSIVE";
  try{await append({stage:"cleanup",phase:"terminal",targetSha256,statementSha256:null,result:outcome()==="PASS"?"OK":outcome()==="FAIL"?"FAIL":outcome()==="BLOCKED"?"BLOCKED":"UNKNOWN"});}catch{result="INCONCLUSIVE";}
  return {schemaVersion:1,kind:"server-owned-rehearsal",runId:journal.runId,engine:p.family,version:p.version,image:p.image,planSha256,executionSha256,stages,backupVerified,cleanup:cleanupOutcome(),journalPersisted:persisted,result:outcome(),release:"INCONCLUSIVE" as const};
}
