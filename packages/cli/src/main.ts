import { dispatch } from "./commands.js";
void dispatch(process.argv.slice(2)).then(result=>{
  if(result.stdout)process.stdout.write(result.stdout);
  if(result.stderr)process.stderr.write(result.stderr);
  process.exitCode=result.code;
}).catch(()=>{process.stderr.write("OFFLINE_OPERATION_BLOCKED\n");process.exitCode=4;});
