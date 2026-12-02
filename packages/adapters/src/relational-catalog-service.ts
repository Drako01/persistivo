import {createHash} from "node:crypto";
import {readLocalJson} from "./local-file.js";
import {parseRelationalCatalog,compareRelationalCatalogs,catalogDependencies,type CatalogSnapshot,type CatalogFamily} from "../../core/src/relational-catalog.js";
import type {SqliteSnapshot} from "./sqlite-catalog.js";
const hash=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const key=(scope:string,name:string)=>hash([scope,name]);
export function normalizeSqliteCatalog(s:SqliteSnapshot,identity:string):CatalogSnapshot{
  const scope="main";
  return parseRelationalCatalog({schemaVersion:1,family:"sqlite",version:s.version,scopeSha256:hash(scope),sourceSha256:hash(identity),
    objects:s.tables.map(t=>({key:key(scope,t.name),digest:hash({table:t,objects:s.schemaObjects.filter(o=>o.table===t.name)}),dependencies:[...new Set(t.foreignKeys.map(f=>key(scope,f.targetTable)))].sort()})),
    omissions:s.omissions});
}
export type ServerCatalogSections={tables:string[][];columns:string[][];constraints:string[][];indexes:string[][];foreignKeys:string[][];rules:string[][]};
export function normalizeServerCatalog(family:Exclude<CatalogFamily,"sqlite">,version:string,scope:string,identity:string,sections:ServerCatalogSections):CatalogSnapshot{
  const {tables,columns,constraints,indexes,foreignKeys,rules}=sections;
  const groups=[columns,constraints,indexes,foreignKeys,rules];
  if(tables.length>1000||groups.some(g=>g.length>10000)||new Set(tables.map(t=>t[0])).size!==tables.length)throw Error("CATALOG_LIMIT");
  const known=new Set(tables.map(t=>t[0]));
  if(groups.some(g=>g.some(r=>!known.has(r[0]))))throw Error("CATALOG_UNBOUND_ROW");
  return parseRelationalCatalog({schemaVersion:1,family,version,scopeSha256:hash(scope),sourceSha256:hash(identity),
    objects:tables.map(t=>{const name=t[0]!;return {key:key(scope,name),digest:hash([t,...groups.map(g=>g.filter(r=>r[0]===name))]),dependencies:[...new Set(foreignKeys.filter(f=>f[0]===name).map(f=>key(f[4]!,f[5]!)))].sort()};}),
    omissions:["RAW_NAMES","BUSINESS_ROWS","VIEW_DEFINITIONS","TRIGGER_DEFINITIONS","CHECK_EXPRESSIONS","FUNCTIONAL_INDEX_EXPRESSIONS"]});
}
export async function reviewCatalogFiles(root:string,before:string,after?:string){
  const a=parseRelationalCatalog((await readLocalJson(root,before,1024*1024)).value);
  return after===undefined?{snapshot:a,dependencies:catalogDependencies(a)}:compareRelationalCatalogs(a,(await readLocalJson(root,after,1024*1024)).value);
}
export async function captureLocalSqliteCatalog(root:string,file:string){
  const {inspectSqliteSource}=await import("./sqlite-catalog.js");
  return normalizeSqliteCatalog(inspectSqliteSource(root,file),file);
}
