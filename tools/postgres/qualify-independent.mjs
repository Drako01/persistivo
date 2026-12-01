// Explicit operator review only; never called by the extension or routine offline CI.
import {createInterface} from "node:readline/promises";
import {loadRuntimeConfig} from "../../dist/packages/adapters/src/runtime-preflight.js";
import {withLocalDocker} from "../../dist/packages/adapters/src/docker-local.js";
import {qualifyIndependentRecovery} from "../../dist/packages/adapters/src/independent-recovery.js";
import {createIndependentJournal,readIndependentJournal} from "../../dist/packages/adapters/src/independent-journal-store.js";
const [root,file,...rest]=process.argv.slice(2);
if(!root||!file||rest.length||!process.stdin.isTTY||!process.stdout.isTTY){console.error("Usage (interactive Linux only): node tools/postgres/qualify-independent.mjs ROOT DRAFT");process.exitCode=2;}
else{
 const rl=createInterface({input:process.stdin,output:process.stdout}),stop=new AbortController(),cancel=()=>stop.abort();
 rl.on("SIGINT",cancel);process.on("SIGINT",cancel);
 try{
  const {config,configSha256}=await loadRuntimeConfig(root,file),journal=await createIndependentJournal(root);
  console.log(JSON.stringify({runId:journal.runId,scope:"two new owned containers; fixed synthetic fixture only"}));
  const report=await withLocalDocker(run=>qualifyIndependentRecovery(run,config,configSha256,async review=>{
   console.log(JSON.stringify(review,null,2));const ms=review.expiresAt-Date.now();if(ms<=0||stop.signal.aborted)return false;
   try{return (await rl.question("Type the exact review SHA-256 to approve (or Enter to decline): ",{signal:AbortSignal.any([stop.signal,AbortSignal.timeout(ms)])})).trim()===review.digest;}catch{return false;}
  },{current:async()=>{try{return (await loadRuntimeConfig(root,file)).configSha256===configSha256;}catch{return false;}},cancelled:()=>stop.signal.aborted},journal.append));
  console.log(JSON.stringify(report,null,2));
  if(report.journalPersisted)console.log(JSON.stringify(await readIndependentJournal(root,journal.runId),null,2));
  process.exitCode=stop.signal.aborted?130:report.result==="PASS"&&report.journalPersisted?0:4;
 }catch{console.error("INDEPENDENT_QUALIFICATION_BLOCKED");process.exitCode=4;}finally{process.off("SIGINT",cancel);rl.close();}
}
