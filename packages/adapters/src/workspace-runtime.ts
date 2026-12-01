import {workspaceLockQuery,parseWorkspaceLocks} from "./workspace-lock-observation.js";
import {workspaceDataQuery} from "../../core/src/workspace-sql.js";
import {observeWorkspaceData} from "./workspace-data-evidence.js";
import type {RuntimeConfig} from "../../core/src/runtime-contract.js";
import type {DockerCommand,DockerWorkspaceOpen} from "./docker-local.js";
import type {buildWorkspacePlan} from "./workspace-plan.js";
import type {WorkspaceEvent} from "../../core/src/workspace-journal.js";
import {hash} from "./runtime-preflight.js";
import {runWorkspaceStatements} from "./workspace-runner.js";
import {psqlArguments} from "./postgres-runtime-program.js";
import {workspaceSetup,workspaceRoleProbe,workspaceRoleExpected,restrictedWorkspaceArgs,workspaceSnapshotQuery,observeWorkspaceSnapshot,emptyWorkspaceModel,workspaceRuntimePolicy} from "./workspace-runtime-program.js";

export type WorkspacePlan=Awaited<ReturnType<typeof buildWorkspacePlan>>;
export type WorkspaceRuntimeOptions={
 plan:WorkspacePlan;
 session:DockerWorkspaceOpen;
 current:()=>Promise<boolean>;
 open:(binding:{planSha256:string;targetSha256:string;executionSha256:string;configSha256:string})=>Promise<{runId:string;append:(e:WorkspaceEvent)=>Promise<void>}>;
};
export function workspaceReviewProgram(plan:WorkspacePlan,config:RuntimeConfig){
 if(plan.manifest.version!==config.engine.version||hash(JSON.stringify(plan.manifest))!==plan.planSha256||hash(JSON.stringify(plan.model))!==plan.manifest.modelSha256||hash(JSON.stringify(plan.data))!==plan.manifest.dataSha256||!plan.steps.length||plan.steps.length!==plan.manifest.steps.length)throw Error("WORKSPACE_RUNTIME_PLAN_MISMATCH");
 for(const [i,s] of plan.steps.entries()){
  const {sql,...binding}=s;
  if(hash(sql)!==s.compiledSha256||JSON.stringify(binding)!==JSON.stringify(plan.manifest.steps[i]))throw Error("WORKSPACE_RUNTIME_PLAN_MISMATCH");
 }
 return {policy:workspaceRuntimePolicy,planSha256:plan.planSha256,manifest:plan.manifest,statements:plan.steps.map(s=>s.sql),setup:workspaceSetup,roleProbe:workspaceRoleProbe,snapshot:workspaceSnapshotQuery,dataQueries:plan.data.map(workspaceDataQuery),baseline:"empty-owned-schema",lockProbe:workspaceLockQuery,recovery:"atomic transaction; verify empty baseline on failure; no automatic retry",cleanup:"owned-container-only"};
}
type Context={id:string;executionSha256:string;configSha256:string;config:RuntimeConfig;run:DockerCommand;verify:()=>Promise<void>;remaining:()=>number;cancelled:()=>boolean};
export async function executeWorkspaceRuntime(options:WorkspaceRuntimeOptions,ctx:Context){
 workspaceReviewProgram(options.plan,ctx.config);
 const current=async()=>{
  if(ctx.cancelled()||ctx.remaining()<1||!await options.current())return false;
  await ctx.verify();return true;
 };
 const call=async(args:readonly string[])=>{
  if(!await current())throw Error("WORKSPACE_RUNTIME_STALE");
  const timeout=Math.min(ctx.remaining(),ctx.config.budgets.statementSeconds*1000);
  if(timeout<1||ctx.cancelled())throw Error("WORKSPACE_RUNTIME_EXPIRED");
  return (await ctx.run(args,timeout)).trim();
 };
 if(!await current())throw Error("WORKSPACE_RUNTIME_STALE");
 const child=await options.open({planSha256:options.plan.planSha256,targetSha256:hash(ctx.id),executionSha256:ctx.executionSha256,configSha256:ctx.configSha256});
 for(const sql of workspaceSetup)if(await call(psqlArguments(ctx.id,sql))!=="")throw Error("WORKSPACE_SETUP_MISMATCH");
 const role=async()=>await call(restrictedWorkspaceArgs(ctx.id,workspaceRoleProbe))===workspaceRoleExpected;
 if(!await role())throw Error("WORKSPACE_ROLE_BLOCKED");
 const before=observeWorkspaceSnapshot(await call(restrictedWorkspaceArgs(ctx.id,workspaceSnapshotQuery)),emptyWorkspaceModel);
 if(!before.matched)throw Error("WORKSPACE_BASELINE_MISMATCH");
 const locks:{total:number;waiting:number}[]=[];
 const observeLocks=async()=>{const v=parseWorkspaceLocks(await call(restrictedWorkspaceArgs(ctx.id,workspaceLockQuery)));if(locks.length>=102)throw Error("WORKSPACE_LOCK_LIMIT");locks.push(v);};
 const result=await runWorkspaceStatements(options.plan,{
  open:async allowed=>{if(!await current()||!await role())throw Error("WORKSPACE_ROLE_BLOCKED");const session=await options.session(ctx.id,allowed);return {execute:async(sql,ms)=>{await observeLocks();const outcome=await session.execute(sql,ms);return outcome;},close:()=>session.close()};},
  current:async()=>await current()&&await role(),
  cancelled:ctx.cancelled,remaining:ctx.remaining,statementTimeoutMs:ctx.config.budgets.statementSeconds*1000
 },child.append);
 let rollbackVerified=false;
 let after:ReturnType<typeof observeWorkspaceSnapshot>|null=null,data:Awaited<ReturnType<typeof observeWorkspaceData>>|null=null;
 try{if(!await role())throw Error("WORKSPACE_ROLE_BLOCKED");after=observeWorkspaceSnapshot(await call(restrictedWorkspaceArgs(ctx.id,workspaceSnapshotQuery)),options.plan.model);if(result.result!=="PASS"&&result.sessionClosed&&!result.commitAcknowledged){rollbackVerified=observeWorkspaceSnapshot(await call(restrictedWorkspaceArgs(ctx.id,workspaceSnapshotQuery)),emptyWorkspaceModel).matched;}if(after.matched&&result.result==="PASS")data=await observeWorkspaceData(options.plan.data,sql=>call(restrictedWorkspaceArgs(ctx.id,sql)));}catch{}
 return {runId:child.runId,planSha256:options.plan.planSha256,before,after,data,locks,rollbackVerified,execution:result,
  result:result.result==="PASS"&&after?.matched&&data?.matched?"PASS" as const:result.result==="FAIL"||result.result==="PASS"&&(after&&!after.matched||data&&!data.matched)?"FAIL" as const:"INCONCLUSIVE" as const,
  release:"INCONCLUSIVE" as const};
}
