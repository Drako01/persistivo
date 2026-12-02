import {createInterface} from "node:readline/promises";
import {rehearseRelational} from "../../adapters/src/relational-service.js";
export async function interactiveRelational(args:readonly string[]){
  const [command,root,file,digest]=args;
  if(command!=="relational-rehearse"||!root||!file||args.length<3||args.length>4||!process.stdin.isTTY||!process.stderr.isTTY){process.stderr.write("INTERACTIVE_APPROVAL_REQUIRED\n");return 4;}
  const input=createInterface({input:process.stdin,output:process.stderr});
  const cancel=new AbortController(),onSignal=()=>cancel.abort();
  process.once("SIGINT",onSignal);
  try{
    const report=await rehearseRelational(root,file,digest,async review=>{
      if(cancel.signal.aborted||Date.now()>=review.expiresAt)return false;
      process.stderr.write(JSON.stringify(review,null,2)+"\n");
      const answer=await input.question("Approve exact SHA-256: ",{signal:cancel.signal}).catch(()=>"");
      return !cancel.signal.aborted&&Date.now()<review.expiresAt&&answer===review.digest;
    },cancel.signal);
    process.stdout.write(JSON.stringify(report,null,2)+"\n");
    return report.result==="PASS"?0:4;
  }catch{process.stderr.write("RELATIONAL_OPERATION_BLOCKED\n");return 4;}
  finally{process.removeListener("SIGINT",onSignal);input.close();}
}
