import { parseSqlServerCatalog,sqlServerOmissions } from "../../core/src/sqlserver-catalog.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { parseMongoMetadata } from "../../core/src/mongodb-metadata.js";
import { hash } from "./runtime-preflight.js";
import type { M9Source } from "../../core/src/m9-source-contract.js";
const digest=(v:unknown)=>hash(JSON.stringify(v));
function obj(v:unknown):Record<string,unknown>{
 if(!v||typeof v!=="object"||Array.isArray(v))throw Error("M9_METADATA_OBJECT");
 return v as Record<string,unknown>;
}
function name(v:unknown):string{
 if(typeof v!=="string"||!v.length||v.length>255||v.includes("\0"))throw Error("M9_METADATA_NAME");
 return v;
}
function rows(v:unknown,limit:number){
 if(!Array.isArray(v)||v.length>limit)throw Error("M9_METADATA_LIMIT");
 return v.map(obj);
}
export function mongoIndexDefinitionSha256(index:Record<string,unknown>){
 const {name:_,ns:__,...definition}=index;
 return digest(definition);
}
export function normalizeM9Mongo(raw:unknown,p:M9Source){
 const v=exactRecord(raw,["version","collections"]);
 if(v.version!==p.version||p.engine!=="mongodb")throw Error("M9_METADATA_VERSION");
 const scopeSha256=digest([p.engine,p.database]);
 const collections=rows(v.collections,100).map(value=>{
  const c=exactRecord(value,["name","options","indexes"]),collection=name(c.name),options=obj(c.options);
  const {validator,...other}=options;
  const indexes=rows(c.indexes,64).map(i=>{
   const indexName=name(i.name);
   return {identitySha256:digest([scopeSha256,collection,indexName]),definitionSha256:mongoIndexDefinitionSha256(i)};
  });
  return {identitySha256:digest([scopeSha256,collection]),validatorSha256:validator===undefined?null:digest(validator),
    optionsSha256:digest(other),indexes};
 });
 // Views and system collections deliberately excluded; never imply full catalog.
 return parseMongoMetadata({schemaVersion:1,kind:"mongodb-metadata-projection",version:p.version,scopeSha256,
 coverage:"partial",collections});
}
export function normalizeM9SqlServer(raw:unknown,p:M9Source){
 const v=exactRecord(raw,["version","tables","columns","indexes","constraints","foreignKeys"]);
 if(v.version!==p.version||p.engine!=="sqlserver")throw Error("M9_METADATA_VERSION");
 const tables=rows(v.tables,1000),groups=["columns","indexes","constraints","foreignKeys"].map(key=>rows(v[key],10000));
 const known=new Set(tables.map(t=>name(t.name)));
 if(known.size!==tables.length||groups.some(g=>g.some(r=>!known.has(name(r.tableName)))))throw Error("M9_METADATA_BINDING");
 const key=(schema:string,table:string)=>digest([schema,table]);
 const objects=tables.map(table=>{
  const tableName=name(table.name),parts=groups.map(g=>g.filter(r=>r.tableName===tableName).map(r=>JSON.stringify(r)).sort());
  const dependencies=[...new Set(groups[3]!.filter(r=>r.tableName===tableName).map(r=>key(name(r.targetSchema),name(r.targetTable))))].sort();
  return {identitySha256:key(p.scope,tableName),definitionSha256:digest([table,...parts]),dependencies};
 }).sort((a,b)=>a.identitySha256.localeCompare(b.identitySha256));
 return parseSqlServerCatalog({schemaVersion:1,kind:"sqlserver-metadata-projection",version:p.version,scopeSha256:digest([p.engine,p.database,p.scope]),
 coverage:"partial",objects,omissions:sqlServerOmissions});
}
