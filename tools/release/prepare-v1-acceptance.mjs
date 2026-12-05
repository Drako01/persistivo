import { consumerPins } from "../validation/consumer-pins.mjs";
// Preview acceptance from exact local reports; never write Git or registries.
import { createHash } from "node:crypto";
import { readExactLocal } from "./installed-integrity.mjs";
import { inspectFile } from "./inspect-vsix.mjs";
import { validateV1Acceptance } from "./release-plan.mjs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const fail = reason => { throw Error("V1_ACCEPTANCE_DENIED: "+reason); };
const markers = {
  windows: "V1_WINDOWS_IMPLEMENTED_SCOPE=PASS",
  wsl: "V1_WSL_IMPLEMENTED_SCOPE=PASS",
  contracts: "V1_NATIVE_CONTRACTS=PASS",
};
export function inspectValidationLog(bytes, platform, sourceSha, priorSha256) {
  if(!Object.hasOwn(markers,platform)||!Buffer.isBuffer(bytes)||bytes.length>32*1024*1024||
     !/^[a-f0-9]{40}$/.test(sourceSha)||!/^[a-f0-9]{64}$/.test(priorSha256))fail("input");
  const lines=new TextDecoder("utf-8",{fatal:true}).decode(bytes).split(/\r?\n/);
  const exact=value=>lines.filter(line=>line===value).length;
  const values=key=>lines.filter(line=>line.startsWith(key+"=")).map(line=>line.slice(key.length+1));
  const uniqueValue=(key,value)=>values(key).length===1&&values(key)[0]===value;
  const tail=lines.filter(Boolean).slice(-6);
  const observed=values("SOURCE_SHA");
  if(!observed.length||observed.some(sha=>sha!==sourceSha)||
     !uniqueValue("VERSION","1.0.0")||!uniqueValue("FINAL_SOURCE_SHA",sourceSha)||
     !uniqueValue("EXIT_CODE","0")||exact(markers[platform])!==1||
     !tail.includes("EXIT_CODE=0")||!tail.includes("FINAL_SOURCE_SHA="+sourceSha)||
     lines.some(line=>/^V1_(?:WINDOWS|WSL|CONTRACTS)=FAIL$/.test(line)))fail("log markers "+platform);
  // A PASS marker must not coexist with a failed or contradictory marker.
  const required = platform === "contracts" ? ["V1_NATIVE_CONTRACTS"] : [
    "V1_INSTALLED_UPGRADE","SQLITE_REAL","V1_OFFLINE_QUALITY","V1_"+platform.toUpperCase()+"_IMPLEMENTED_SCOPE",
    ...(platform==="wsl"?["LOCAL_DOCKER","M3_DOCKER_MATRIX","M4_DOCKER_MATRIX","M5_SERVER_MATRIX",
      "MYSQL_TLS","MARIADB_TLS","M9_MONGO_STANDALONE_FIXTURE","M9_MONGO_INDEPENDENT_RESTORE",
      "M9_MONGO_SINGLE_NODE_REPLICA","M9_SQLSERVER_DEVELOPER_FIXTURE","M9_SQLSERVER_INDEPENDENT_RESTORE",
      "M9_MONGO_CRASH_RECOVERY","M9_SQLSERVER_CRASH_RECOVERY","M9_MONGODB_TLS_SOURCE_REAL","M9_SQLSERVER_TLS_SOURCE_REAL"]:[]),
  ];
  if (required.some(key=>values(key).length>1)) fail("contradictory markers "+platform);
  if(platform!=="contracts"){
    const digests=values("V1_LOCAL_VSIX_SHA256");
    if(digests.length!==1||!/^[a-f0-9]{64}$/.test(digests[0]))fail("local VSIX "+platform);
    const receipts=values("V1_LOCAL_VSIX_RECEIPT");
    if(receipts.length!==1)fail("local VSIX binding "+platform);
    let proof;
    try{proof=JSON.parse(receipts[0]);}catch{fail("local VSIX binding "+platform);}
    if(!proof||proof.artifact!=="persistivo-1.0.0.vsix"||proof.sha256!==digests[0]||proof.version!=="1.0.0"||proof.sourceSha!==sourceSha)fail("local VSIX binding "+platform);
  }
  if(platform!=="contracts"&&(!uniqueValue("PRIOR_VSIX_SHA256",priorSha256)||exact("V1_INSTALLED_UPGRADE=PASS")!==1||
     exact("SQLITE_REAL=PASS")!==1||exact("V1_OFFLINE_QUALITY=PASS SOURCE_SHA="+sourceSha)!==1||
     exact("V1_"+platform.toUpperCase()+"_ACCEPTANCE=NOT_RUN")!==1))fail("upgrade or runtime "+platform);
  if(platform==="wsl"&&["LOCAL_DOCKER=PASS","M3_DOCKER_MATRIX=PASS SOURCE_SHA="+sourceSha,
    "M4_DOCKER_MATRIX=PASS SOURCE_SHA="+sourceSha,"M5_SERVER_MATRIX=PASS SOURCE_SHA="+sourceSha,"MYSQL_TLS=PASS","MARIADB_TLS=PASS","M9_MONGO_STANDALONE_FIXTURE=PASS","M9_MONGO_INDEPENDENT_RESTORE=PASS","M9_MONGO_SINGLE_NODE_REPLICA=PASS","M9_SQLSERVER_DEVELOPER_FIXTURE=PASS","M9_SQLSERVER_INDEPENDENT_RESTORE=PASS","M9_MONGO_CRASH_RECOVERY=PASS","M9_SQLSERVER_CRASH_RECOVERY=PASS","M9_MONGODB_TLS_SOURCE_REAL=PASS","M9_SQLSERVER_TLS_SOURCE_REAL=PASS"].some(marker=>exact(marker)!==1))fail("WSL engine coverage");
  if(platform==="contracts"){
    const actual=new Map();
    for(const line of lines){
      if(!line.startsWith("{"))continue;
      let row;try{row=JSON.parse(line);}catch{continue;}
      if(!row||typeof row.consumer!=="string")continue;
      if(actual.has(row.consumer))fail("duplicate consumer");
      actual.set(row.consumer,row);
    }
    for(const name of ["probato-pr","noditrivo","orquestivo","contractivo","vivativo"]){
      const r=actual.get(name);
      if(!r||r.result!=="PASS"||r.contract!=="native-v1"||r.sourceSha!==consumerPins[name])fail("consumer "+name);
    }
    const vinculivo=actual.get("vinculivo");
    if(!vinculivo||vinculivo.contract!=="vinculivo-evidence-v1"||vinculivo.result!=="PASS"||vinculivo.sourceSha!==consumerPins.vinculivo)fail("Vinculivo");
    const harness=actual.get("armotusitio-ide-harness");
    if(!harness||harness.sourceSha!==consumerPins["armotusitio-ide-harness"]||harness.runner!=="native-python"||harness.mcp!=="PASS"||harness.gate!=="PASS"||harness.providerInvocation!==false)fail("Harness");
    if(actual.size!==Object.keys(consumerPins).length)fail("unexpected consumer");
    if(exact("V1_RELEASE_AUTHORIZED=NO")!==1)fail("contract authority");
  }
  return {platform,sourceSha,result:"PASS",logSha256:hash(bytes)};
}
export function prepareAcceptance({pending,sourceSha,priorSha256,logs,ownerAcceptance,operatorAcceptance,visualAcceptance}){
  if(pending?.schemaVersion!==1||pending.version!=="1.0.0"||pending.status!=="pending"||
      ownerAcceptance!==true||operatorAcceptance!==true||visualAcceptance!==true)fail("explicit human acceptance");
  const localReports=Object.keys(markers).map(platform=>inspectValidationLog(logs[platform],platform,sourceSha,priorSha256));
  const acceptance={...pending,status:"qualified",v1:{reviewedSourceSha:sourceSha,priorVsixSha256:priorSha256,localReports,ownerAcceptance,operatorAcceptance,visualAcceptance}};
  validateV1Acceptance(acceptance);
  return acceptance;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [windows,wsl,contracts,prior,priorSha256,...flags]=process.argv.slice(2);
  if(!windows||!wsl||!contracts||!prior||!/^[a-f0-9]{64}$/.test(priorSha256??"")||
     flags.join(" ")!=="--accept-owner --accept-operator --accept-visual")fail("Usage: prepare-v1-acceptance WINDOWS_LOG WSL_LOG CONTRACTS_LOG PRIOR_VSIX PRIOR_SHA256 --accept-owner --accept-operator --accept-visual");
  const sourceSha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8",timeout:10000}).trim();
  if(execFileSync("git",["status","--porcelain"],{encoding:"utf8",timeout:10000}).trim())fail("clean checkout required");
  const artifact=await inspectFile(resolve(prior));
  if(artifact.version!=="0.5.0"||artifact.artifactSha256!==priorSha256)fail("prior VSIX");
  const pending=JSON.parse(await readExactLocal(resolve("release/acceptance.json"),16384));
  const logs=Object.fromEntries(await Promise.all(Object.entries({windows,wsl,contracts}).map(async ([key,path])=>[key,await readExactLocal(resolve(path),32*1024*1024)])));
  const acceptance=prepareAcceptance({pending,sourceSha,priorSha256,logs,ownerAcceptance:true,operatorAcceptance:true,visualAcceptance:true});
  if(execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8",timeout:10000}).trim()!==sourceSha||execFileSync("git",["status","--porcelain"],{encoding:"utf8",timeout:10000}).trim())fail("checkout changed");
  console.log(JSON.stringify(acceptance,null,2));
}
