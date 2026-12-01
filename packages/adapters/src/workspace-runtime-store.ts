import {exactRecord,sha256} from "../../core/src/rehearsal-contract.js";
import {runtimeRunId} from "../../core/src/runtime-journal.js";
import {readRuntimeJournal,publishRuntimeArtifact,rootGuard} from "./runtime-journal-store.js";
import {createWorkspaceJournal,readWorkspaceJournal} from "./workspace-journal-store.js";
import {readLocalJson} from "./local-file.js";
import {hash} from "./runtime-preflight.js";
import type {WorkspacePlan} from "./workspace-runtime.js";
type Binding={planSha256:string;targetSha256:string;executionSha256:string;configSha256:string};
function parseBinding(input:unknown){
 const r=exactRecord(input,["schemaVersion","kind","runId","parentRunId","planSha256","targetSha256","executionSha256","configSha256"]);
 if(r.schemaVersion!==1||r.kind!=="workspace-runtime-binding")throw Error("WORKSPACE_BINDING_INVALID");
 const runId=runtimeRunId(r.runId),parentRunId=runtimeRunId(r.parentRunId);
 if(runId===parentRunId)throw Error("WORKSPACE_BINDING_INVALID");
 return {schemaVersion:1 as const,kind:"workspace-runtime-binding" as const,runId,parentRunId,planSha256:sha256(r.planSha256),targetSha256:sha256(r.targetSha256),executionSha256:sha256(r.executionSha256),configSha256:sha256(r.configSha256)};
}
export async function bindWorkspaceRuntime(root:string,parentRunId:string,plan:WorkspacePlan,binding:Binding){
 const {selected,verify}=await rootGuard(root),p=await readRuntimeJournal(selected,parentRunId);
 if(p.lastPhase!=="backup-verify"||!p.interrupted||p.targetSha256!==binding.targetSha256||p.executionSha256!==binding.executionSha256||p.configSha256!==binding.configSha256||plan.planSha256!==binding.planSha256)throw Error("WORKSPACE_PARENT_MISMATCH");
 const j=await createWorkspaceJournal(selected,plan.planSha256,plan.steps);
 const r=parseBinding({schemaVersion:1,kind:"workspace-runtime-binding",runId:j.runId,parentRunId,...binding});
 await verify();await publishRuntimeArtifact(selected,"workspace-binding-"+j.runId+".json",JSON.stringify(r)+"\n");await verify();
 return j;
}
export async function reviewBoundWorkspace(root:string,plan:WorkspacePlan,input:string){
 const id=runtimeRunId(input),{selected,verify}=await rootGuard(root),file="workspace-binding-"+id+".json";
 const raw=await readLocalJson(selected,file,8192),b=parseBinding(raw.value);
 if(b.runId!==id||b.planSha256!==plan.planSha256)throw Error("WORKSPACE_BINDING_MISMATCH");
 const p=await readRuntimeJournal(selected,b.parentRunId),child=await readWorkspaceJournal(selected,id,plan.planSha256,plan.steps);
 const parentMatched=p.targetSha256===b.targetSha256&&p.executionSha256===b.executionSha256&&p.configSha256===b.configSha256;
 const parentClean=parentMatched&&!p.residual&&!p.interrupted&&p.claimedCleanup==="CLEANED";
 if(hash((await readLocalJson(selected,file,8192)).bytes)!==hash(raw.bytes))throw Error("WORKSPACE_BINDING_CHANGED");
 await verify();
 return {...child,kind:"bound-workspace-review" as const,parentMatched,parentClean,parentClaimedResult:p.claimedResult,parentChainSha256:p.chainSha256,bindingSha256:hash(raw.bytes),release:"INCONCLUSIVE" as const,executable:false as const};
}
