import {createHash} from "node:crypto";
import {loadCatalog} from "./metadata-analysis.js";
import {catalogDependencies} from "../../core/src/dependencies.js";
import {compareSchemas} from "../../core/src/schema-diff.js";
import type {Snapshot} from "../../core/src/catalog.js";

const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function projectPostgresCatalog(snapshot:Snapshot){
 const graph=catalogDependencies(snapshot);
 return {family:"postgresql" as const,version:snapshot.engine.version,objects:snapshot.tables.map(t=>{
  const key=hash([t.namespace,t.name]);
  const dependencies=[...new Set(graph.edges.filter(e=>e.status==="resolved"&&hash(e.from)===key).map(e=>hash(e.to)))];
  const components=[
   ...t.columns.map(x=>({kind:"column",key:hash([key,"column",x.name]),digest:hash(x)})),
   ...t.constraints.map(x=>({kind:"constraint",key:hash([key,"constraint",x.name]),digest:hash(x)})),
   ...t.indexes.map(x=>({kind:"index",key:hash([key,"index",x.name]),digest:hash(x)}))
  ];
  return {key,digest:hash(t),dependencies,components};
 }),unresolved:graph.unresolved,dependencyIssues:graph.edges.filter(e=>e.status!=="resolved").map(e=>({from:hash(e.from),to:hash(e.to),status:e.status})),cycleGroups:graph.cycles.length,release:"INCONCLUSIVE" as const};
}
export async function postgresCatalogView(root:string,file:string){
 const c=await loadCatalog(root,file);
 return {...projectPostgresCatalog(c.snapshot),normalizedSha256:c.normalizedSha256};
}
export async function postgresDriftView(root:string,before:string,after:string){
 const a=await loadCatalog(root,before),b=await loadCatalog(root,after),diff=compareSchemas(a.snapshot,b.snapshot);
 const kind=(v:string)=>v==="only-before"?"removed":v==="only-after"?"added":"changed";
 return {family:"postgresql",version:a.snapshot.engine.version,comparable:diff.comparable,changes:diff.differences.filter(d=>d.object==="table").map(d=>({key:hash(d.identity),kind:kind(d.kind)})),componentChanges:diff.differences.filter(d=>d.object!=="table").map(d=>({object:hash(d.identity.slice(0,2)),key:hash(d.identity),component:d.object,kind:kind(d.kind)})),beforeSha256:a.normalizedSha256,afterSha256:b.normalizedSha256,release:"INCONCLUSIVE"};
}
