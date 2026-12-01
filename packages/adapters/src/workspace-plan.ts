import {join} from "node:path";
import {realpath} from "node:fs/promises";
import {analyzeProject} from "./metadata-analysis.js";
import {readBounded} from "./local-file.js";
import {hash} from "./runtime-preflight.js";
import {rootGuard} from "./runtime-journal-store.js";
import {parseWorkspaceStatement,compileWorkspaceOperation,validateWorkspaceState,workspacePolicy,workspaceSchema,workspaceLimits,type WorkspaceOperation} from "../../core/src/workspace-sql.js";
import {inspectPostgres} from "../../core/src/lexical.js";
export async function buildWorkspacePlan(root:string,projectFile:string){
 const {selected,verify}=await rootGuard(root),{project,report}=await analyzeProject(selected,projectFile);
 if(report.duplicates.length||report.gaps.length||!report.migrations.length||report.migrations.length>workspaceLimits.files)throw Error("WORKSPACE_ORDER_BLOCKED");
 const operations:WorkspaceOperation[]=[],steps:{ordinal:number;sourceOrdinal:number;sourceSha256:string;statementSha256:string;compiledSha256:string;sql:string}[]=[];
 const sources=report.migrations.map(m=>({ordinal:m.ordinal,sha256:m.sha256,bytes:m.bytes}));
 for(const m of report.migrations){
  await verify();const path=join(selected,m.relativePath);if(await realpath(path)!==path)throw Error("SOURCE_CHANGED");
  const bytes=await readBounded(path,m.bytes);if(hash(bytes)!==m.sha256)throw Error("SOURCE_CHANGED");
  const sql=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes),lexical=inspectPostgres(sql);
  if(lexical.status!=="partial"||!lexical.spans.length)throw Error("WORKSPACE_SOURCE_BLOCKED");
  for(const span of lexical.spans){
   if(steps.length>=workspaceLimits.statements-2)throw Error("WORKSPACE_STATEMENT_LIMIT");
   const raw=sql.slice(span.start,span.end),op=parseWorkspaceStatement(raw),compiled=compileWorkspaceOperation(op);
   if(compiled.length>workspaceLimits.statementBytes)throw Error("WORKSPACE_STATEMENT_LIMIT");
   operations.push(op);steps.push({ordinal:steps.length+1,sourceOrdinal:m.ordinal,sourceSha256:m.sha256,statementSha256:hash(raw),compiledSha256:hash(compiled),sql:compiled});
  }
 }
 const {schema:model,data}=validateWorkspaceState(operations);
 const current=await analyzeProject(selected,projectFile);
 if(current.project.configSha256!==project.configSha256||JSON.stringify(current.report.migrations.map(m=>({ordinal:m.ordinal,sha256:m.sha256,bytes:m.bytes})))!==JSON.stringify(sources))throw Error("WORKSPACE_PLAN_CHANGED");
 await verify();
 const boundary=(sql:"BEGIN"|"COMMIT")=>({ordinal:0,sourceOrdinal:0,sourceSha256:hash(workspacePolicy),statementSha256:hash("transaction:"+sql),compiledSha256:hash(sql),sql});
 const transactional=[boundary("BEGIN"),...steps,boundary("COMMIT")].map((s,i)=>({...s,ordinal:i+1}));
 const manifest={schemaVersion:1,transaction:"atomic" as const,kind:"workspace-rehearsal-plan",policy:workspacePolicy,engine:"postgresql",version:project.config.version,schema:workspaceSchema,projectSha256:project.configSha256,sources,steps:transactional.map(({sql,...s})=>s),modelSha256:hash(JSON.stringify(model)),dataSha256:hash(JSON.stringify(data))};
 return {manifest,planSha256:hash(JSON.stringify(manifest)),steps:transactional,model,data};
}
export async function workspacePlanSummary(root:string,projectFile:string){
 const p=await buildWorkspacePlan(root,projectFile);
 return {kind:"workspace-plan-review" as const,planSha256:p.planSha256,projectSha256:p.manifest.projectSha256,modelSha256:p.manifest.modelSha256,files:p.manifest.sources.length,statements:p.steps.length,tables:p.model.tables.length,indexes:p.model.indexes.length,verdict:"BLOCKED" as const,release:"INCONCLUSIVE" as const,executable:false as const};
}
