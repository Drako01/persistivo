// This transport is used only by the private-cluster integration harness.
import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
export function openStatementSession({bin,env,socket}){
 const child=spawn(bin+"/psql",["-h",socket,"-p","55432","-U","postgres","-d","postgres","-w","-X","-q","-A","-t","-v","ON_ERROR_STOP=1","-v","VERBOSITY=verbose"],{env,shell:false,stdio:["pipe","pipe","pipe"]});
 let ended=false,exitCode=null,exitSignal=null,stderr="",stdout="",pending=null,closing=false,killed=false;
 let resolveExit;const exited=new Promise(resolve=>{resolveExit=resolve;});
 const stop=()=>{killed=true;child.kill("SIGKILL");};
 const complete=outcome=>{if(!pending)return;const p=pending;pending=null;clearTimeout(p.timer);p.resolve(outcome);};
 child.stdout.setEncoding("utf8");child.stderr.setEncoding("utf8");
 child.stdout.on("data",chunk=>{
  stdout+=chunk;if(stdout.length>16384){stop();complete({kind:"unknown"});return;}
  if(pending&&stdout.split(/\r?\n/).includes(pending.marker)){
   // Fixed mutating statements return no rows; unexpected output is not success.
   const lines=stdout.split(/\r?\n/).filter(Boolean);
   if(lines.length===1&&stderr===""){stdout="";complete({kind:"success"});}
   else{stop();complete({kind:"unknown"});}
  }
 });
 child.stderr.on("data",chunk=>{stderr+=chunk;if(stderr.length>16384){stop();complete({kind:"unknown"});}});
 child.stdin.on("error",()=>{if(!ended&&!closing){stop();complete({kind:"unknown"});}});
 child.on("error",()=>{killed=true;complete({kind:"unknown"});});
 child.on("close",(code,signal)=>{
  ended=true;exitCode=code;exitSignal=signal;
  if(pending){
   const match=!killed&&!signal&&code===3?/^ERROR:\s+([0-9A-Z]{5}):/m.exec(stderr):null;
   complete(match?{kind:"sql-error",sqlState:match[1]}:{kind:"unknown"});
  }
  resolveExit();
 });
 return {
  execute(sql){
   if(ended||pending||closing||killed||typeof sql!=="string"||sql.length>1024||/[\r\n\\;]/.test(sql))return Promise.resolve({kind:"unknown"});
   stdout="";stderr="";
   return new Promise(resolve=>{
    const marker="persistivo_"+randomBytes(16).toString("hex");
    pending={marker,resolve,timer:setTimeout(()=>{stop();complete({kind:"unknown"});},10000)};
    child.stdin.write(sql+";\n\\echo "+marker+"\n");
   });
  },
  async close(){
   if(pending){stop();complete({kind:"unknown"});}
   closing=true;if(!ended)child.stdin.end();
   const timer=setTimeout(stop,10000);try{await exited;}finally{clearTimeout(timer);}
   return !killed&&!exitSignal&&(exitCode===0||exitCode===3);
  }
 };
}
