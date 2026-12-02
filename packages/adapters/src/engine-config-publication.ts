import {createHash,randomBytes} from "node:crypto";
import {link,lstat,open,realpath,unlink} from "node:fs/promises";
import {join} from "node:path";
import {parseEngineProjectConfig} from "../../core/src/engine-project-config.js";
import {readLocalJson} from "./local-file.js";
import {rootGuard} from "./runtime-journal-store.js";

export const engineConfigFilename="persistivo-engine.json";
/** Explicit create-only publication. No replacement of project or runtime files. */
export async function saveNewEngineConfiguration(root:string,input:unknown,current:()=>boolean=()=>true){
 const config=parseEngineProjectConfig(input,true),guard=await rootGuard(root);
 const bytes=JSON.stringify(config,null,2)+"\n",sha256=createHash("sha256").update(bytes).digest("hex");
 const temp=join(guard.selected,".persistivo-config-"+randomBytes(16).toString("hex")+".tmp");
 const target=join(guard.selected,engineConfigFilename);
 await guard.verify();if(!current())throw Error("ENGINE_CONFIG_CANCELLED");
 const handle=await open(temp,"wx",0o600);
 const identity=await handle.stat({bigint:true});
 try{
  try{await handle.writeFile(bytes,"utf8");await handle.sync();}finally{await handle.close();}
  await guard.verify();
  const check=await open(temp,"r");try{
   const s=await check.stat({bigint:true});
   if(!s.isFile()||!s.ino||s.dev!==identity.dev||s.ino!==identity.ino||s.size!==BigInt(Buffer.byteLength(bytes)))throw Error("ENGINE_CONFIG_TEMP_CHANGED");
  }finally{await check.close();}
  if((await lstat(temp)).isSymbolicLink()||await realpath(temp)!==temp)throw Error("ENGINE_CONFIG_TEMP_CHANGED");
  await guard.verify();if(!current())throw Error("ENGINE_CONFIG_CANCELLED");
  await link(temp,target);
  const written=await readLocalJson(guard.selected,engineConfigFilename,16384);
  if(createHash("sha256").update(written.bytes).digest("hex")!==sha256)throw Error("ENGINE_CONFIG_PUBLISH_CHANGED");
  await guard.verify();
  return {file:engineConfigFilename,sha256,created:true as const};
 }finally{
  // Never remove a file whose identity cannot still be established.
  await guard.verify();
  const cleanup=await open(temp,"r");try{
   const s=await cleanup.stat({bigint:true});
   if(!s.isFile()||!s.ino||s.dev!==identity.dev||s.ino!==identity.ino)throw Error("ENGINE_CONFIG_TEMP_RESIDUAL");
  }finally{await cleanup.close();}
  if((await lstat(temp)).isSymbolicLink()||await realpath(temp)!==temp)throw Error("ENGINE_CONFIG_TEMP_RESIDUAL");
  await unlink(temp);
 }
}
