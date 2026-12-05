import { maxReviewSources } from "../../core/src/review-source-slots.js";
import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { frameworkId, frameworkPath, sqlPath, type FrameworkEntry } from "../../core/src/framework-manifest.js";
import { inspectFrameworkDependencies } from "../../core/src/framework-dependencies.js";
import { compareNativeVersions, nativeVersion } from "../../core/src/native-framework.js";
import { gooseVersion, parseGooseSections } from "../../core/src/goose-native.js";
import { limits } from "../../core/src/migrations.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import { relationalRisks } from "../../core/src/relational-risk.js";
import { summarizeGrammar } from "../../core/src/postgres-grammar.js";
import { staticRisks } from "../../core/src/risk-rules.js";
import { parseEngineFramework, reviewEngineFrameworkLedger } from "./engine-framework.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { checkedPath } from "./framework-analysis.js";
import { hash } from "./runtime-preflight.js";
import type { FindingTarget } from "./finding-targets.js";

/** Review explicitly exported phases, never load a migration script or infer
 * rollback correctness. Missing rollback remains a distinct unknown. */
export async function reviewFrameworkPhases(root: string, selection: string, ledgerFile?: string,
  onSources?: (targets: readonly (FindingTarget | null)[]) => void) {
  const guard = await rootGuard(root);
  const raw = await readLocalJson(guard.selected, selection, 262144);
  const r = exactRecord(raw.value, ["schemaVersion","kind","framework","engine","version","entries"]);
  if (r.schemaVersion !== 1 || r.kind !== "framework-phase-selection" || !Array.isArray(r.entries) ||
      !r.entries.length || r.entries.length > limits.files || ledgerFile === selection) throw Error("FRAMEWORK_PHASE_SELECTION");
  const entries = r.entries.map(value => {
    const e = exactRecord(value, ["id","up","down","dependsOn","nativeCombined"]);
    if (typeof e.nativeCombined !== "boolean" || !Array.isArray(e.dependsOn) ||
        e.dependsOn.length > limits.files) throw Error("FRAMEWORK_PHASE_SELECTION");
    const id = frameworkId(e.id), up = sqlPath(e.up), down = e.down === null ? null : sqlPath(e.down);
    return { id, up, down, dependsOn: e.dependsOn.map(frameworkId), nativeCombined:e.nativeCombined };
  });
  const manifest = parseEngineFramework({schemaVersion:1,kind:"framework-sql-export",framework:r.framework,
    engine:r.engine,version:r.version,entries:entries.map(e=>({id:e.id,path:e.up,dependsOn:e.dependsOn,sha256:"0".repeat(64)}))});
  const framework = manifest.framework;
  const paths = entries.flatMap(e=>e.down ? [e.up,e.down] : [e.up]);
  if (paths.length > limits.files || new Set(paths.map(p=>p.toLowerCase())).size !== paths.length)
    throw Error("FRAMEWORK_PHASE_PATHS");
  let previousNative: string | undefined;
  for (const e of entries) {
    if (!frameworkPath(framework,e.up) || e.nativeCombined && (framework !== "goose" || e.down !== null || manifest.profile.family !== "postgresql"))
      throw Error("FRAMEWORK_PHASE_IDENTITY");
    if (framework === "flyway" || framework === "prisma" || framework === "go-migrate") {
      if (nativeVersion(framework,e.up) !== e.id) throw Error("FRAMEWORK_PHASE_IDENTITY");
      if (framework === "flyway" && e.down !== null) {
        const undo = e.down.split("/").at(-1)!;
        if (!/^U[0-9]+(?:[._][0-9]+)*__[A-Za-z0-9_-]+\.sql$/.test(undo) ||
            nativeVersion("flyway", "V" + undo.slice(1)) !== e.id)
          throw Error("FRAMEWORK_PHASE_PAIR");
      }
      if (framework === "go-migrate" && e.down !== null && e.down !== e.up.replace(/\.up\.sql$/, ".down.sql"))
        throw Error("FRAMEWORK_PHASE_PAIR");
    }
    if (framework === "goose" && gooseVersion(e.up) !== e.id) throw Error("FRAMEWORK_PHASE_IDENTITY");
    if (["flyway", "prisma", "go-migrate", "goose"].includes(framework)) {
      if (previousNative !== undefined && compareNativeVersions(previousNative, e.id) >= 0)
        throw Error("FRAMEWORK_NATIVE_ORDER");
      previousNative = e.id;
    }
    if (framework === "typeorm" && !/^[A-Za-z][A-Za-z0-9_]*\d{13}$/.test(e.id)) throw Error("FRAMEWORK_PHASE_IDENTITY");
  }
  const adapter=resolveEngine(manifest.profile.family);
  const digests=new Map<string,string>();
  const targets: FindingTarget[]=[];
  let totalBytes=0,statements=0,findings=0;
  const load=async(path:string)=>{
    await guard.verify();
    const bytes=await readBounded(await checkedPath(guard.selected,path),limits.bytes-totalBytes);
    totalBytes+=bytes.length;
    const digest=hash(bytes);
    digests.set(path,digest);
    return {text:new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes),bytes:bytes.length,digest,path};
  };
  function inspect(source:Awaited<ReturnType<typeof load>>,sql:string,firstLine:number) {
    const projection=adapter.inspect(sql);
    const risks=adapter.family==="postgresql"?staticRisks(summarizeGrammar(sql),hash(sql)):relationalRisks(projection,hash(sql));
    statements+=projection.statements.length;findings+=risks.length;
    if(statements>10000||findings>20000)throw Error("FRAMEWORK_PHASE_LIMIT");
    const rows=risks.map(f=>{
      const sourceIndex=targets.length;
      if(sourceIndex<maxReviewSources)targets.push({relativePath:source.path,sha256:source.digest,bytes:source.bytes,line:firstLine+f.line-1,column:f.column});
      return {id:f.id,severity:f.severity,line:firstLine+f.line-1,column:f.column,sourceIndex:sourceIndex<maxReviewSources?sourceIndex:null};
    });
    return {sourceSha256:source.digest,phaseSha256:hash(sql),status:projection.status,statements:projection.statements.length,findings:rows};
  }
  const migrations=[];
  const ledgerEntries:FrameworkEntry[]=[];
  for(const [index,e] of entries.entries()){
    const up=await load(e.up);
    ledgerEntries.push({id:e.id,path:e.up,sha256:up.digest,dependsOn:e.dependsOn});
    let upReview,downReview;
    if(e.nativeCombined){
      const phases=parseGooseSections(up.text), upStart=up.text.indexOf("-- +goose Up")+"-- +goose Up".length;
      const line=(offset:number)=>up.text.slice(0,offset).split("\n").length;
      upReview=inspect(up,phases.up.text,line(upStart));
      downReview=inspect(up,phases.down.text,line(up.text.length-phases.down.text.length));
    }else{
      if(framework==="goose"&&/--\s*\+goose\b/i.test(up.text))throw Error("FRAMEWORK_PHASE_COMBINED");
      upReview=inspect(up,up.text,1);
      const down=e.down?await load(e.down):null;
      if(down&&framework==="goose"&&/--\s*\+goose\b/i.test(down.text))throw Error("FRAMEWORK_PHASE_COMBINED");
      downReview=down?inspect(down,down.text,1):null;
    }
    migrations.push({ordinal:index+1,upReview,downReview,rollback:downReview?"declared":"unknown"});
  }
  const ledgerInput=ledgerFile===undefined?null:await readLocalJson(guard.selected,ledgerFile,262144);
  let ledger=null;
  if(ledgerInput){
    const wrapper=exactRecord(ledgerInput.value,["schemaVersion","engine","version","ledger"]);
    if(wrapper.schemaVersion!==1||wrapper.engine!==manifest.profile.family||wrapper.version!==manifest.profile.version)
      throw Error("FRAMEWORK_LEDGER_BINDING");
    ledger=reviewEngineFrameworkLedger({...manifest,entries:ledgerEntries},wrapper.ledger);
  }
  for(const [path,digest] of digests){
    await guard.verify();
    if(hash(await readBounded(await checkedPath(guard.selected,path),limits.bytes))!==sha256(digest))
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if(!(await readLocalJson(guard.selected,selection,262144)).bytes.equals(raw.bytes)||
    (ledgerFile!==undefined&&ledgerInput&&!(await readLocalJson(guard.selected,ledgerFile,262144)).bytes.equals(ledgerInput.bytes)))
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  await guard.verify();
  onSources?.(targets);
  return {kind:"framework-phase-review",framework,profile:manifest.profile,selectionSha256:hash(raw.bytes),
    ledgerSha256:ledgerInput?hash(ledgerInput.bytes):null,ledger,dependencies:inspectFrameworkDependencies(ledgerEntries),
    migrations,totalBytes,statements,findings,rollbackVerified:false,provenance:"declared-unverified",verdict:"INCONCLUSIVE",executable:false};
}
