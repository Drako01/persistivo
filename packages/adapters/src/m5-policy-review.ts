import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { evaluateM5Gate, evidenceDigest } from "../../core/src/m5-evidence.js";
import { reviewM5RelationalRun } from "./m5-evidence-review.js";
import { reviewReleaseDossier } from "./release-dossier.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { parseM5Selection, resolveM5Selection } from "./m5-selection.js";
import { evaluateM5LocalClaims } from "../../core/src/m5-local-gate.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";

export async function reviewM5Policy(root:string,file:string) {
  const guard=await rootGuard(root),raw=await readLocalJson(guard.selected,file,16384);
  if(raw.value&&typeof raw.value==="object"&&"schemaVersion" in raw.value&&raw.value.schemaVersion===2)return reviewScopedPolicy(guard,raw,file);
  const p=exactRecord(raw.value,["schemaVersion","kind","mode","current","baseline","dossier"]);
  if(p.schemaVersion!==1||p.kind!=="m5-local-policy"||(p.mode!=="strict"&&p.mode!=="regression-only")) throw Error("M5_POLICY_INVALID");
  const binding=(v:unknown)=>{
    const r=exactRecord(v,["runId","sha256"]);
    return {runId:runtimeRunId(r.runId),sha256:sha256(r.sha256)};
  };
  const selected=binding(p.current),baseline=p.baseline===null?null:binding(p.baseline);
  if((p.mode==="strict")!== (baseline===null)) throw Error("M5_POLICY_BASELINE");
  const current=await reviewM5RelationalRun(guard.selected,selected.runId);
  const prior=baseline?await reviewM5RelationalRun(guard.selected,baseline.runId):undefined;
  if(current.sha256!==selected.sha256||(baseline&&prior?.sha256!==baseline.sha256)) throw Error("M5_POLICY_STALE");
  const dossier=p.dossier===null?null:exactRecord(p.dossier,["file","sha256"]);
  let releaseReview=null;
  if(dossier){
    if(typeof dossier.file!=="string"||dossier.file.toLowerCase()===file.toLowerCase()) throw Error("M5_DOSSIER_INVALID");
    const expected=sha256(dossier.sha256);
    const d=await reviewReleaseDossier(guard.selected,dossier.file);
    if(d.inputSha256!==expected) throw Error("M5_DOSSIER_STALE");
    releaseReview={inputSha256:d.inputSha256,checks:d.checks,counts:d.counts,verdict:d.verdict};
    if(evidenceDigest(await reviewReleaseDossier(guard.selected,dossier.file))!==evidenceDigest(d)) throw Error("M5_DOSSIER_STALE");
  }
  const gate=evaluateM5Gate(current,p.mode,prior,baseline?.sha256);
  if((await reviewM5RelationalRun(guard.selected,selected.runId)).sha256!==selected.sha256|| (baseline&&(await reviewM5RelationalRun(guard.selected,baseline.runId)).sha256!==baseline.sha256)||hash((await readLocalJson(guard.selected,file,16384)).bytes)!==hash(raw.bytes)) throw Error("M5_POLICY_STALE");
  await guard.verify();
  return {...gate,policySha256:hash(raw.bytes),runSha256:current.sha256,baselineSha256:baseline?.sha256??null,dossier:releaseReview,provenance:"local-unverified" as const,publicationAuthorized:false as const};
}

async function reviewScopedPolicy(guard:Awaited<ReturnType<typeof rootGuard>>,raw:Awaited<ReturnType<typeof readLocalJson>>,file:string){
 const p=exactRecord(raw.value,["schemaVersion","kind","scope","mode","current","baseline","dossier"]);
 if(p.schemaVersion!==2||p.kind!=="m5-local-policy"||(p.mode!=="strict"&&p.mode!=="regression-only")||(p.scope!=="static-review"&&p.scope!=="owned-rehearsal"))throw Error("M5_POLICY_INVALID");
 const bind=(v:unknown)=>{
   const b=exactRecord(v,["selection","sha256"]),s=parseM5Selection(b.selection);
   if(s.kind==="import"||s.kind==="legacy"||((p.scope==="static-review")!==(s.kind==="static")))throw Error("M5_POLICY_PROVENANCE");
   if(Object.values(s).some(x=>typeof x==="string"&&x.toLowerCase()===file.toLowerCase()))throw Error("M5_POLICY_RECURSIVE");
   return {selection:b.selection,sha256:sha256(b.sha256)};
 };
 const a=bind(p.current),b=p.baseline===null?null:bind(p.baseline);
 if((p.mode==="strict")!==(b===null))throw Error("M5_POLICY_BASELINE");
 const current=await resolveM5Selection(guard.selected,a.selection),baseline=b?await resolveM5Selection(guard.selected,b.selection):undefined;
 if(current.sha256!==a.sha256||(b&&baseline?.sha256!==b.sha256))throw Error("M5_POLICY_STALE");
 const local=evaluateM5LocalClaims(current,p.scope,p.mode,baseline,b?.sha256);
 let releaseReview=null;
 if(p.dossier!==null){
   const d=exactRecord(p.dossier,["file","sha256"]);
   if(typeof d.file!=="string"||d.file.toLowerCase()===file.toLowerCase())throw Error("M5_DOSSIER_INVALID");
   const result=await reviewReleaseDossier(guard.selected,d.file);
   if(result.inputSha256!==sha256(d.sha256))throw Error("M5_DOSSIER_STALE");
   releaseReview={inputSha256:result.inputSha256,checks:result.checks,counts:result.counts,verdict:result.verdict};
   if(evidenceDigest(await reviewReleaseDossier(guard.selected,d.file))!==evidenceDigest(result))throw Error("M5_DOSSIER_STALE");
 }
 if((await resolveM5Selection(guard.selected,a.selection)).sha256!==a.sha256||(b&&(await resolveM5Selection(guard.selected,b.selection)).sha256!==b.sha256)||hash((await readLocalJson(guard.selected,file,16384)).bytes)!==hash(raw.bytes))throw Error("M5_POLICY_STALE");
 await guard.verify();
 return {...local,kind:"m5-gate" as const,claimedVerdict:local.verdict,policySha256:hash(raw.bytes),runSha256:current.sha256,baselineSha256:b?.sha256??null,dossier:releaseReview,provenance:"local-reconciled-unverified" as const,publicationAuthorized:false as const};
}
