import {createHash} from "node:crypto";
import {checkedPath} from "./framework-analysis.js";
import {readBounded} from "./local-file.js";
import {rootGuard} from "./runtime-journal-store.js";
import {limits} from "../../core/src/migrations.js";
export type FindingTarget={relativePath:string;sha256:string;bytes:number;line:number;column:number};
const row=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const pathOk=(v:unknown):v is string=>typeof v==="string"&&v.length<=240&&/^[A-Za-z0-9_-]+\/[0-9]{1,12}_[A-Za-z0-9_-]+\.sql$/.test(v);
/** Row indices are host-local capabilities; the Webview never submits a path or location. */
export function findingTargets(value:unknown):readonly (FindingTarget|null)[]{
 const outer=row(value),r=row(outer.report??value);
 if(!Array.isArray(r.migrations))return [];
 const targets:(FindingTarget|null)[]=[];
 for(const raw of r.migrations.slice(0,100)){
  const m=row(raw);
  if(!Array.isArray(m.findings))continue;
  for(const rawFinding of m.findings){
   if(targets.length>=200)return targets;
   const f=row(rawFinding);
   targets.push(pathOk(m.relativePath)&&digest(m.sha256)&&integer(m.bytes,0,limits.bytes)&&f.sourceHash===m.sha256&&integer(f.line,1,limits.bytes)&&integer(f.column,1,limits.bytes)?{relativePath:m.relativePath,sha256:m.sha256,bytes:m.bytes,line:f.line,column:f.column}:null);
  }
 }
 return targets;
}
export async function readFindingSource(root:string,target:FindingTarget){
 if(!pathOk(target.relativePath)||!digest(target.sha256)||!integer(target.bytes,0,limits.bytes)||!integer(target.line,1,limits.bytes)||!integer(target.column,1,limits.bytes))throw Error("FINDING_SOURCE_INVALID");
 const guard=await rootGuard(root),path=await checkedPath(guard.selected,target.relativePath);
 const raw=await readBounded(path,target.bytes);
 if(raw.length!==target.bytes||createHash("sha256").update(raw).digest("hex")!==target.sha256)throw Error("FINDING_SOURCE_CHANGED");
 if(await checkedPath(guard.selected,target.relativePath)!==path)throw Error("FINDING_SOURCE_CHANGED");
 await guard.verify();
 const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(raw),lines=text.split(/\r\n|\r|\n/);
 if(target.line>lines.length||target.column>lines[target.line-1]!.length+1)throw Error("FINDING_LOCATION_CHANGED");
 return {path,text,line:target.line,column:target.column};
}
