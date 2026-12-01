import {randomBytes} from "node:crypto";
import {parseStrictJson} from "../../core/src/strict-json.js";
import {sha256} from "../../core/src/rehearsal-contract.js";
import {exactContainerId,runtimePolicyVersion,versionNumber,runtimeMounts,socketMount,type RuntimeConfig} from "../../core/src/runtime-contract.js";
import {inspectContainer,inspectLiveIsolation,inspectLiveBudgets,ownsContainer,one,record,type OwnedTarget} from "../../core/src/docker-inspection.js";
import type {DockerCommand} from "./docker-local.js";
import {daemonObservation,imageObservation,hash} from "./runtime-preflight.js";
import {createArguments,fixtureProgram,psqlArguments,startupCommand} from "./postgres-runtime-program.js";

export type Review={phase:"provision"|"execute";digest:string;details:unknown;expiresAt:number};
export type Approve=(review:Review)=>Promise<boolean>;
type Outcome="NOT_RUN"|"PASS"|"FAIL"|"BLOCKED"|"INCONCLUSIVE";
export type RuntimeGuard={current:()=>Promise<boolean>;cancelled:()=>boolean};

export async function qualifyRuntime(run:DockerCommand,config:RuntimeConfig,configSha256:string,approve:Approve,guard:RuntimeGuard,now=()=>Date.now()){
  sha256(configSha256);
  const start=now(),deadline=start+config.budgets.runSeconds*1000;
  const checks:{id:string;result:Outcome}[]=[];
  const journal:{phase:string;elapsedMs:number}[]=[];
  let target:OwnedTarget|undefined,daemonId="",attempted=false,cleanup:"NOT_REQUIRED"|"CLEANED"|"UNKNOWN"="NOT_REQUIRED";
  let result:Outcome="BLOCKED",planSha256="",executionSha256="",phase="preflight";
  const mark=(next:string)=>{phase=next;journal.push({phase,elapsedMs:Math.max(0,now()-start)});};
  const remaining=()=>Math.max(0,deadline-now());
  const call:DockerCommand=(args,timeout)=>{const ms=Math.min(timeout,remaining());if(ms<1||guard.cancelled())throw new Error("RUN_CANCELLED_OR_EXPIRED");return run(args,ms);};
  const assertDaemon=async(command:DockerCommand)=>{const d=await daemonObservation(command);if(!d.ready||d.id!==daemonId)throw new Error("DAEMON_CHANGED");};
  const assertConfig=async()=>{if(!await guard.current())throw new Error("CONFIG_CHANGED");};
  const inspect=async(command:DockerCommand)=>parseStrictJson(await command(["container","inspect",target!.id],10000));
  const verify=async(running:boolean)=>{
    await assertConfig();await assertDaemon(call);
    const v=inspectContainer(await inspect(call),target!,config,startupCommand(config));
    if(!v.ready||v.running!==running)throw new Error("TARGET_ISOLATION_BLOCKED");
  };
  const review=async(phase:Review["phase"],details:unknown)=>{
    const digest=hash(JSON.stringify(details));
    if(phase==="provision")planSha256=digest;else executionSha256=digest;
    return remaining()>0&&!guard.cancelled()&&await approve({phase,digest,details,expiresAt:deadline})&&remaining()>0&&!guard.cancelled();
  };
  try{
    mark("preflight");await assertConfig();
    const daemon=await daemonObservation(call);if(!daemon.ready)throw new Error("DAEMON_UNQUALIFIED");daemonId=daemon.id;
    const image=await imageObservation(call,config);if(!image.ready)throw new Error("IMAGE_UNQUALIFIED");
    const nonce=hash(randomBytes(32)),args=createArguments(config,image.id,nonce);
    const plan={policyVersion:runtimePolicyVersion,daemonSha256:hash(daemonId),configSha256,expiresAt:deadline,imageId:image.id,create:args,
      program:fixtureProgram,cleanup:"inspect ownership then remove exact ID; no volume removal"};
    mark("provision-approval");
    if(!await review("provision",plan))throw new Error("APPROVAL_DENIED");
    await assertConfig();await assertDaemon(call);const again=await imageObservation(call,config);
    if(!again.ready||again.id!==image.id)throw new Error("IMAGE_CHANGED");
    mark("create");attempted=true;cleanup="UNKNOWN";
    const id=exactContainerId((await call(args,30000)).trim());target={id,imageId:image.id,nonce};
    mark("inspect-created");await verify(false);
    mark("execution-approval");
    if(!await review("execute",{planSha256,targetId:id,targetSha256:hash(id),expiresAt:deadline,command:startupCommand(config),program:fixtureProgram}))throw new Error("APPROVAL_DENIED");
    await verify(false);
    mark("start");await call(["container","start",id],30000);
    mark("readiness");
    let ready=false;
    for(let i=0;i<20&&remaining()>0;i++){
      await verify(true);
      try{await call(["container","exec",id,"pg_isready","-q","-h",socketMount,"-U","postgres","-d","postgres"],3000);ready=true;break;}catch{}
      await new Promise(resolve=>setTimeout(resolve,Math.min(250,remaining())));
    }
    if(!ready)throw new Error("POSTGRES_NOT_READY");
    mark("live-isolation");await verify(true);
    const live=inspectLiveIsolation(await call(["container","exec",id,"cat","/proc/self/mountinfo"],3000),await call(["container","exec",id,"ls","-1","/sys/class/net"],3000),await call(["container","exec",id,"cat","/proc/self/status"],3000));
    if(!live.ready)throw new Error("LIVE_ISOLATION_BLOCKED");
    checks.push({id:"live-isolation",result:"PASS"});
    mark("live-budgets");await verify(true);
    const budget=inspectLiveBudgets(await call(["container","exec",id,"cat","/sys/fs/cgroup/cpu.max","/sys/fs/cgroup/memory.max","/sys/fs/cgroup/memory.swap.max","/sys/fs/cgroup/pids.max"],3000),config);
    if(!budget.ready)throw new Error("LIVE_BUDGETS_BLOCKED");
    checks.push({id:"live-budgets",result:"PASS"});
    mark("server-profile");await verify(true);
    const profile=await call(psqlArguments(id,"SELECT current_setting('server_version_num'),current_setting('listen_addresses'),(SELECT setting FROM pg_settings WHERE name='statement_timeout'),(SELECT setting FROM pg_settings WHERE name='lock_timeout');"),config.budgets.statementSeconds*1000);
    if(profile.trim()!==[versionNumber(config),"",config.budgets.statementSeconds*1000,config.budgets.lockSeconds*1000].join("|"))throw new Error("SERVER_PROFILE_MISMATCH");
    checks.push({id:"server-profile",result:"PASS"});
    for(const step of fixtureProgram){
      mark(step.id);await verify(true);
      const actual=await call(psqlArguments(id,step.sql),config.budgets.statementSeconds*1000);
      if(actual.trim()!==step.expected){checks.push({id:step.id,result:"FAIL"});result="FAIL";throw new Error("FIXTURE_MISMATCH");}
      checks.push({id:step.id,result:"PASS"});
    }
    result="PASS";mark("completed");
  }catch{
    if(result!=="FAIL")result=checks.length?"INCONCLUSIVE":"BLOCKED";
  }finally{
    // Cleanup is independently bounded and may only target the exact freshly created ID.
    if(target){
      const cleanupDeadline=now()+20000;
      const clean:DockerCommand=(args,timeout)=>{const ms=Math.min(timeout,cleanupDeadline-now());if(ms<1)throw new Error("CLEANUP_EXPIRED");return run(args,ms);};
      try{
        await assertDaemon(clean);const inspected=await inspect(clean);
        if(!ownsContainer(inspected,target))throw new Error("CLEANUP_OWNERSHIP_UNVERIFIED");
        const mounts=one(inspected).Mounts;
        const knownMounts=Array.isArray(mounts)&&mounts.every(v=>{const m=record(v);return m.Type==="tmpfs"&&runtimeMounts.some(path=>path===m.Destination);});
        await clean(["container","rm","-f",target.id],10000);
        await assertDaemon(clean);
        const left=await clean(["container","ls","-aq","--no-trunc","--filter","id="+target.id],5000);
        if(left.trim()===""&&knownMounts)cleanup="CLEANED";
      }catch{cleanup="UNKNOWN";}
    }
  }
  return {kind:"postgres-runtime-qualification" as const,policyVersion:runtimePolicyVersion,configSha256,planSha256,executionSha256,
    phase,checks,journal,result:result==="PASS"&&cleanup!=="CLEANED"?"BLOCKED":result,cleanup,attempted,cancelled:guard.cancelled(),elapsedMs:Math.max(0,now()-start),
    verdict:"INCONCLUSIVE" as const,release:"INCONCLUSIVE" as const,userMigrationsExecuted:false as const};
}
