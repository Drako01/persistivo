// Interactive Linux-only operator rehearsal. No source connections, image pulls or arbitrary SQL.
import {createInterface} from "node:readline/promises";
import {buildWorkspacePlan} from "../../dist/packages/adapters/src/workspace-plan.js";
import {loadRuntimeConfig} from "../../dist/packages/adapters/src/runtime-preflight.js";
import {withLocalDocker} from "../../dist/packages/adapters/src/docker-local.js";
import {createRuntimeJournal,publishRuntimeArtifact} from "../../dist/packages/adapters/src/runtime-journal-store.js";
import {bindWorkspaceRuntime,reviewBoundWorkspace} from "../../dist/packages/adapters/src/workspace-runtime-store.js";
import {qualifyRuntime} from "../../dist/packages/adapters/src/runtime-qualification.js";
const [root,project,draft,...extra]=process.argv.slice(2);
if(!root||!project||!draft||extra.length||!process.stdin.isTTY||!process.stdout.isTTY){
 console.error("Usage (interactive Linux only): node tools/postgres/rehearse-workspace-docker.mjs ROOT CONFIG DRAFT");process.exitCode=2;
}else{
 const rl=createInterface({input:process.stdin,output:process.stdout}),stop=new AbortController(),cancel=()=>stop.abort();
 rl.on("SIGINT",cancel);process.on("SIGINT",cancel);
 try{
  const plan=await buildWorkspacePlan(root,project),{config,configSha256}=await loadRuntimeConfig(root,draft),parent=await createRuntimeJournal(root);
  const current=async()=>{try{return (await buildWorkspacePlan(root,project)).planSha256===plan.planSha256&&(await loadRuntimeConfig(root,draft)).configSha256===configSha256;}catch{return false;}};
  console.log(JSON.stringify({parentRunId:parent.runId,planSha256:plan.planSha256}));
  const report=await withLocalDocker((run,_fixed,session)=>qualifyRuntime(run,config,configSha256,async review=>{
   console.log(JSON.stringify(review,null,2));
   const ms=review.expiresAt-Date.now();if(ms<=0||stop.signal.aborted)return false;
   try{return (await rl.question("Type the exact review SHA-256 to approve: ",{signal:AbortSignal.any([stop.signal,AbortSignal.timeout(ms)])})).trim()===review.digest;}catch{return false;}
  },{current,cancelled:()=>stop.signal.aborted},undefined,parent.append,undefined,undefined,{
   plan,session,current,open:async b=>{const j=await bindWorkspaceRuntime(root,parent.runId,plan,b);console.log(JSON.stringify({workspaceRunId:j.runId}));return j;}
  }));
  const review=report.workspaceResult?await reviewBoundWorkspace(root,plan,report.workspaceResult.runId).catch(()=>null):null;
  if(report.journalPersisted)await publishRuntimeArtifact(root,"workspace-evidence-"+parent.runId+".json",JSON.stringify({schemaVersion:1,kind:"workspace-runtime-evidence",parentRunId:parent.runId,report,review})+"\n");
  console.log(JSON.stringify({report,review},null,2));
  process.exitCode=stop.signal.aborted?130:report.result==="PASS"&&review?.parentClean&&review.claimedResult==="PASS"?0:4;
 }catch{console.error("WORKSPACE_DOCKER_REHEARSAL_BLOCKED");process.exitCode=4;}finally{process.off("SIGINT",cancel);rl.close();}
}
