import {createHash} from "node:crypto";
import {readLocalJson} from "./local-file.js";
import {compileRelationalPlan} from "../../core/src/relational-plan.js";
import {persistRelationalEvidence} from "./relational-evidence.js";
import type {Approve} from "./runtime-qualification.js";
export async function inspectRelationalPlan(root:string,file:string){
  const raw=await readLocalJson(root,file,262144),plan=compileRelationalPlan(raw.value),sourceSha256=createHash("sha256").update(raw.bytes).digest("hex");
  return {sourceSha256,plan,executable:false as const,release:"INCONCLUSIVE" as const};
}
export async function rehearseRelational(root:string,file:string,imageDigest:string|undefined,approve:Approve,signal?:AbortSignal){
  const {plan}=await inspectRelationalPlan(root,file);
  if(plan.engine==="sqlite"){
    if(imageDigest!==undefined)throw Error("SQLITE_IMAGE_NOT_ALLOWED");
    const {rehearseSqlite}=await import("./sqlite-runtime.js");
    const report=await rehearseSqlite(root,file,approve,signal);
    if(report.journalPersisted)await persistRelationalEvidence(root,report);
    return report;
  }
  if(!imageDigest)throw Error("SERVER_IMAGE_DIGEST_REQUIRED");
  const {rehearseServer}=await import("./server-runtime.js");
  const report=await rehearseServer(root,file,imageDigest,approve,signal);
  if(report.journalPersisted)await persistRelationalEvidence(root,report);
  return report;
}
