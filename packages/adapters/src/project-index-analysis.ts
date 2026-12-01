import {lstat,realpath} from "node:fs/promises";
import {join} from "node:path";
import {parseProjectIndex,parseRetentionPolicy,planRetention} from "../../core/src/project-index.js";
import {compareMigrationVersions} from "../../core/src/native-framework.js";
import {frameworkId,parseFrameworkManifest} from "../../core/src/framework-manifest.js";
import {readLocalJson} from "./local-file.js";
import {rootGuard} from "./runtime-journal-store.js";
import {analyzeFramework} from "./framework-analysis.js";
import {runtimeHistory} from "./runtime-evidence-store.js";
import {hash} from "./runtime-preflight.js";
async function index(root:string,file:string){
 const guard=await rootGuard(root), raw=await readLocalJson(guard.selected,file,262144), projects=parseProjectIndex(raw.value),digest=hash(raw.bytes);
 const verify=async()=>{await guard.verify();if(hash((await readLocalJson(guard.selected,file,262144)).bytes)!==digest)throw Error("PROJECT_INDEX_CHANGED");};
 const resolveProject=async(id:string)=>{
  const p=projects.find(p=>p.id===frameworkId(id));if(!p)throw Error("UNKNOWN_PROJECT");
  let directory=guard.selected;
  for(const part of p.directory.split("/")){
   directory=join(directory,part);const s=await lstat(directory);
   if(!s.isDirectory()||s.isSymbolicLink()||await realpath(directory)!==directory)throw Error("UNSAFE_PROJECT_DIRECTORY");
  }
  const projectGuard=await rootGuard(directory);
  const raw=await readLocalJson(directory,p.manifest,262144),report=await analyzeFramework(directory,p.manifest);
  if(hash(raw.bytes)!==report.inputSha256)throw Error("PROJECT_MANIFEST_CHANGED");
  await projectGuard.verify();await verify();
  return {manifest:parseFrameworkManifest(raw.value),report,verify:projectGuard.verify};
 };
 return {projects,digest,verify,resolveProject};
}
export async function reviewIndexedProject(root:string,file:string,id:string){
 const i=await index(root,file), p=await i.resolveProject(id);
 return {kind:"indexed-project-review",indexSha256:i.digest,projectOrdinal:i.projects.findIndex(p=>p.id===id)+1,projectCount:i.projects.length,manifestSha256:p.report.inputSha256,files:p.report.files.length,statements:p.report.analysis.statements,blocked:p.report.dependencies.blocked.length,executable:false,verdict:"INCONCLUSIVE"} as const;
}
export async function compareIndexedProjects(root:string,file:string,pair:string){
 const parts=pair.split(":");if(parts.length!==2||parts[0]===parts[1])throw Error("INVALID_PROJECT_PAIR");
 const i=await index(root,file),a=await i.resolveProject(parts[0]!),b=await i.resolveProject(parts[1]!);
 await a.verify();await b.verify();await i.verify();
 return {...compareMigrationVersions(a.manifest,b.manifest),indexSha256:i.digest,beforeSha256:a.report.inputSha256,afterSha256:b.report.inputSha256};
}
export async function retentionReview(root:string,file:string){
 const {selected,verify}=await rootGuard(root),raw=await readLocalJson(selected,file,8192),policy=parseRetentionPolicy(raw.value);
 const history=await runtimeHistory(selected);
 if(hash((await readLocalJson(selected,file,8192)).bytes)!==hash(raw.bytes))throw Error("RETENTION_POLICY_CHANGED");
 await verify();return {...planRetention(history.runs,policy),policySha256:hash(raw.bytes)};
}
