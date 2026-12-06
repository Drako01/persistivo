// CI wrapper: only allow known offline gate commands. No shell execution,
// source connection, arbitrary CLI subcommands, or automatic release promotion.
import { dispatch } from "../../dist/packages/cli/src/commands.js";
import { realpath, writeFile, lstat } from "node:fs/promises";
import { resolve, dirname, basename } from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const leaf = name => typeof name==="string"&&/^[a-zA-Z0-9_-]{1,80}\.json$/.test(name);
export async function offlineCiGate(args) {
  const [root, mode, config, policy, ...rest]=args;
  if (!root || !leaf(config) || rest.length || !["project","framework","enterprise"].includes(mode) ||
      (mode==="enterprise"? !leaf(policy) : mode==="framework"?policy!==undefined:policy!==undefined&&!leaf(policy)))
    throw Error("CI_GATE_ARGUMENTS");
  const selected=await realpath(resolve(root));
  const command=mode==="enterprise"?"enterprise-gate":mode==="framework"?"engine-framework-gate":"engine-static-gate";
  const result=await dispatch([command,selected,config,...(policy?[policy]:[])]);
  if(![0,1,3,4].includes(result.code))throw Error("CI_GATE_EXIT");
  let verdict="BLOCKED",reportSha256=null;
  if(result.stdout){
    if(Buffer.byteLength(result.stdout)>5*1024*1024)throw Error("CI_GATE_REPORT_LIMIT");
    const report=JSON.parse(result.stdout);
    verdict=report.verdict;
    if(!["PASS","FAIL","INCONCLUSIVE","BLOCKED"].includes(verdict))throw Error("CI_GATE_VERDICT");
    if((result.code===0&&verdict!=="PASS")||(result.code===1&&!["FAIL","BLOCKED"].includes(verdict))||
       (result.code===3&&verdict!=="INCONCLUSIVE")||(result.code===4&&verdict!=="BLOCKED"))throw Error("CI_GATE_INCONSISTENT");
    reportSha256=hash(result.stdout);
  }else if(result.code!==4)throw Error("CI_GATE_MISSING_REPORT");
  // No paths, migration identifiers, policy values, or raw stderr in artifacts.
  return {schemaVersion:1,kind:"persistivo-offline-ci-gate",mode,verdict,sourceExitCode:result.code,
    reportSha256,release:"INCONCLUSIVE",publicationAuthorized:false,executable:false};
}
async function main(){
  const [output,...args]=process.argv.slice(2);
  if(!output||basename(output)!=="persistivo-ci-gate.json")throw Error("CI_GATE_OUTPUT");
  const target=resolve(output),parent=dirname(target);
  if(await realpath(parent)!==parent||!(await lstat(parent)).isDirectory())throw Error("CI_GATE_OUTPUT");
  const report=await offlineCiGate(args);
  await writeFile(target,JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log(JSON.stringify(report));
  process.exitCode=report.verdict==="PASS"?0:report.verdict==="FAIL"||report.verdict==="BLOCKED"?1:3;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  main().catch(()=>{console.error("CI_GATE_BLOCKED");process.exitCode=4;});
