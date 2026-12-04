import { opendir } from "node:fs/promises";
import { exactRecord, sha256, boundedInteger } from "../../core/src/rehearsal-contract.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";

export type M9Family = "mongodb" | "sqlserver";
export function m9Family(value:unknown):M9Family {
  if(value!=="mongodb"&&value!=="sqlserver")throw Error("M9_ENGINE_INVALID");
  return value;
}
export function m9RunId(value:unknown){
  if(typeof value!=="string"||!/^[a-f0-9]{32}$/.test(value))throw Error("M9_RUN_ID_INVALID");
  return value;
}
export const m9Prefix=(family:M9Family)=>family==="mongodb"?"m9-mongo-":"m9-mssql-";
const stages=["setup","up","down","forward"];
const phaseKeys:Readonly<Record<string,readonly string[]>>={
  review:["sourceSha256","version","imageDigest"],
  "provision-approved":["approvalSha256"],
  "create-intent":["imageSha256"],
  created:["targetSha256"],
  "execute-approved":["approvalSha256"],
  "bootstrap-intent":[],
  "bootstrap-observed":["roleVerified","versionVerified"],
  "statement-intent":["stage","ordinal","statementSha256"],
  "statement-observed":["stage","ordinal","statementSha256"],
  "check-observed":["stage","id","expected","actual","result"],
  terminal:["result","cleanup","cancelled"],
};
const checkIds=["row-count","amount-sum","missing-currency","currency-column","nullable-currency","currency-index"];
function validateEvent(input:unknown){
  if(!input||typeof input!=="object"||Array.isArray(input))throw Error("M9_EVENT_INVALID");
  const phase=(input as Record<string,unknown>).phase;
  if(typeof phase!=="string"||!Object.hasOwn(phaseKeys,phase))throw Error("M9_EVENT_INVALID");
  const event=exactRecord(input,["phase",...phaseKeys[phase]!]);
  for(const [key,value] of Object.entries(event)){
    if(key.endsWith("Sha256"))sha256(value);
    else if(key==="imageDigest"&&(typeof value!=="string"||!/^sha256:[a-f0-9]{64}$/.test(value)))throw Error("M9_EVENT_DIGEST");
    else if(key==="version"&&(typeof value!=="string"||!/^(?:8\.0\.\d{1,3}|16\.0\.\d{1,6}\.\d{1,5})$/.test(value)))throw Error("M9_EVENT_VERSION");
    else if(key==="stage"&&!stages.includes(String(value)))throw Error("M9_EVENT_STAGE");
    else if(key==="ordinal")boundedInteger(value,1,100);
    else if(key==="id"&&!checkIds.includes(String(value)))throw Error("M9_EVENT_CHECK");
    else if(key==="expected"||key==="actual")boundedInteger(value,0,Number.MAX_SAFE_INTEGER);
    else if(key==="result"&&!["PASS","FAIL","BLOCKED","INCONCLUSIVE"].includes(String(value)))throw Error("M9_EVENT_RESULT");
    else if(key==="cleanup"&&!["CLEANED","UNKNOWN","NOT_REQUIRED"].includes(String(value)))throw Error("M9_EVENT_CLEANUP");
    else if(key==="cancelled"&&typeof value!=="boolean")throw Error("M9_EVENT_CANCELLED");
  }
  if(phase==="bootstrap-observed"&&(event.roleVerified!==true||event.versionVerified!==true))throw Error("M9_EVENT_BOOTSTRAP");
  if(phase==="check-observed"&&event.result!==(event.actual===event.expected?"PASS":"FAIL"))throw Error("M9_CHECK_MISMATCH");
  return event;
}
export async function reviewM9Journal(root:string,familyInput:unknown,runInput:unknown){
  const family=m9Family(familyInput),runId=m9RunId(runInput),guard=await rootGuard(root);
  const prefix=m9Prefix(family)+runId+"-",files:string[]=[];
  let scanned=0;
  for await(const item of await opendir(guard.selected)){
    if(++scanned>10000)throw Error("M9_JOURNAL_ROOT_LIMIT");
    if(!item.name.startsWith(prefix))continue;
    if(!item.isFile()||item.isSymbolicLink()||!/^\d{3}\.json$/.test(item.name.slice(prefix.length)))
      throw Error("M9_JOURNAL_ENTRY_INVALID");
    files.push(item.name);
    if(files.length>128)throw Error("M9_JOURNAL_LIMIT");
  }
  files.sort();
  if(!files.length)throw Error("M9_JOURNAL_MISSING");
  let previousSha256:string|null=null,planSha256:string|null=null,sourceSha256:string|null=null,
    targetSha256:string|null=null,imageDigest:string|null=null,version:string|null=null;
  let terminal:Record<string,unknown>|null=null;
  let intents=0,observed=0,checks=0,failed=0,started=false;
  let pending:Record<string,unknown>|null=null;
  let lastTime=0;
  const prelude=["review","provision-approved","create-intent","created",
    ...(family==="sqlserver"?["bootstrap-intent","execute-approved"]:["execute-approved","bootstrap-intent"]),
    "bootstrap-observed"];
  let preludeIndex=0,stageIndex=0,ordinal=0;
  const stageChecks=new Set<string>();
  const expectedChecks=(index:number)=>family==="mongodb"?["row-count","missing-currency","amount-sum"]:
    index%2===0?["row-count","amount-sum","currency-column"]:
      ["row-count","amount-sum","missing-currency","nullable-currency","currency-index"];
  const completeStage=()=>ordinal>0&&expectedChecks(stageIndex).every(id=>stageChecks.has(id));
  for(const [i,file] of files.entries()){
    if(file!==prefix+String(i+1).padStart(3,"0")+".json"||terminal)throw Error("M9_JOURNAL_SEQUENCE");
    await guard.verify();
    const raw=await readLocalJson(guard.selected,file,65536);
    const entry=exactRecord(raw.value,["schemaVersion","kind","runId","seq","previousSha256","planSha256","at","event"]);
    const parsedPlan=sha256(entry.planSha256);
    if(entry.schemaVersion!==1||entry.kind!==family+"-owned-checkpoint"||entry.runId!==runId||
      entry.seq!==i+1||entry.previousSha256!==previousSha256||(planSha256!==null&&planSha256!==parsedPlan)||
      typeof entry.at!=="string")throw Error("M9_JOURNAL_BINDING");
    const date=new Date(entry.at),time=date.getTime();
    if(!Number.isFinite(time)||date.toISOString()!==entry.at||time<lastTime)throw Error("M9_JOURNAL_TIME");
    lastTime=time;
    planSha256=parsedPlan;
    const event=validateEvent(entry.event);
    if(i===0){
      if(event.phase!=="review")throw Error("M9_JOURNAL_REVIEW");
      sourceSha256=sha256(event.sourceSha256);imageDigest=String(event.imageDigest);version=String(event.version);
    }else if(event.phase==="review")throw Error("M9_JOURNAL_REVIEW");
    if(event.phase!=="terminal"){
      if(preludeIndex<prelude.length){
        if(event.phase!==prelude[preludeIndex++])throw Error("M9_JOURNAL_PRELUDE");
      }else{
        if(!["statement-intent","statement-observed","check-observed"].includes(String(event.phase)))
          throw Error("M9_JOURNAL_PRELUDE");
        if(event.stage!==stages[stageIndex]){
          if(stageIndex>=stages.length-1||!completeStage()||pending||
            event.stage!==stages[stageIndex+1]||event.phase!=="statement-intent")
            throw Error("M9_JOURNAL_STAGE_ORDER");
          stageIndex++;ordinal=0;stageChecks.clear();
        }
        if(event.phase==="statement-intent"){
          if(stageChecks.size||event.ordinal!==ordinal+1)throw Error("M9_JOURNAL_ORDINAL");
          ordinal++;
        }
        if(event.phase==="check-observed"){
          const id=String(event.id);
          if(!ordinal||!expectedChecks(stageIndex).includes(id)||stageChecks.has(id))
            throw Error("M9_JOURNAL_CHECK_ORDER");
          stageChecks.add(id);
        }
      }
    }
    if(event.phase==="create-intent")started=true;
    if(event.phase==="created"){
      if(!started||targetSha256!==null)throw Error("M9_JOURNAL_TARGET");
      targetSha256=sha256(event.targetSha256);
    }
    if(event.phase==="statement-intent"){
      if(pending||!targetSha256)throw Error("M9_JOURNAL_STATEMENT");
      pending=event;intents++;
    }
    if(event.phase==="statement-observed"){
      if(!pending||event.stage!==pending.stage||event.ordinal!==pending.ordinal||
        event.statementSha256!==pending.statementSha256)throw Error("M9_JOURNAL_STATEMENT");
      pending=null;observed++;
    }
    if(event.phase==="check-observed"){
      if(pending||!targetSha256)throw Error("M9_JOURNAL_CHECK");
      checks++;if(event.result==="FAIL")failed++;
    }
    if(event.phase==="terminal"){
      if(event.result==="PASS"&&(pending||failed||!checks||!targetSha256||event.cleanup!=="CLEANED"||event.cancelled!==false||preludeIndex!==prelude.length||stageIndex!==stages.length-1||!completeStage()))
        throw Error("M9_JOURNAL_TERMINAL");
      terminal=event;
    }
    previousSha256=hash(raw.bytes);
  }
  await guard.verify();
  return {kind:"m9-journal-review",family,runId,planSha256,sourceSha256,imageDigest,version,targetSha256,
    chainSha256:previousSha256,records:files.length,intents,observed,checks,failed,
    provisionAttempted:started,claimedResult:terminal?.result??"INCONCLUSIVE",
    cleanup:terminal?.cleanup??"UNKNOWN",complete:terminal!==null,
    provenance:"local-unverified",release:"INCONCLUSIVE",executable:false};
}
