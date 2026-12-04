import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { evaluateM5Gate, evidenceDigest } from "../../core/src/m5-evidence.js";
import { reviewM5RelationalRun } from "./m5-evidence-review.js";
import { reviewReleaseDossier } from "./release-dossier.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";

export async function reviewM5Policy(root:string,file:string) {
  const guard=await rootGuard(root),raw=await readLocalJson(guard.selected,file,16384);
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
