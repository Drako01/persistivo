// Explicit opt-in against trusted, clean consumer checkouts. No installation or repo modification.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { realpath,mkdtemp,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { dispatch } from "../../dist/packages/cli/src/commands.js";

const pins={
 "probato-pr":{sha:"743528e240ffeff8cac32e5277a0f358fec2d77f",source:"src/reports/sarif-import.ts"},
 noditrivo:{sha:"127e8ad9115cdd34967002407ed38f15a32e0b9f",source:"src/core/evidence.ts"},
 orquestivo:{sha:"2dad9fc0e3acfaa72a296cee2d081e359b0cd715",source:"src/core/evidence/intent.ts"},
 contractivo:{sha:"97db588635e0292306b09e3b80246f415f566d4e",source:"packages/adapters/src/evidence-validation.ts"},
 vivativo:{sha:"388e9bb1249f1aa596bccc4b948453c45897e536",source:"packages/contracts/src/manifest.ts"},
};
const [consumer,checkout,...rest]=process.argv.slice(2);
if(!Object.hasOwn(pins,consumer)||!checkout||rest.length)throw Error("Usage: test-native-consumer-contract CONSUMER TRUSTED_CHECKOUT");
const pin=pins[consumer],root=await realpath(checkout);
const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",timeout:10000}).trim();
const verify=()=>{assert.equal(git("rev-parse","HEAD"),pin.sha);assert.equal(git("status","--porcelain"),"");};
verify();
const source=await realpath(join(root,pin.source));
assert.equal(source,join(root,pin.source));
const temporary=await realpath(await mkdtemp(join(tmpdir(),"persistivo-consumer-")));
try{
 let native;
 if(consumer==="noditrivo"||consumer==="contractivo"){
   // Both native modules have runtime imports supported by Node strip-types.
   // Noditrivo imports only built-ins at runtime.
   native=await import(pathToFileURL(source).href);
 }else{
   // Use only the pinned consumer's existing build dependencies. Bundle in RAM.
   const require=createRequire(join(root,"package.json"));
   const esbuild=require("esbuild");
   const entry=consumer==="probato-pr"?{stdin:{contents:'export { importSarif } from "./src/reports/sarif-import"; export { ReviewEngine } from "./src/core/review-engine";',resolveDir:root,loader:"ts"}}:{entryPoints:[source]};
   const result=await esbuild.build({...entry,absWorkingDir:root,bundle:true,platform:"node",format:"cjs",target:"node22",write:false,logLevel:"silent"});
   assert.equal(result.outputFiles.length,1);
   const output=join(temporary,"consumer.cjs");
   await writeFile(output,result.outputFiles[0].contents,{flag:"wx"});
   native=createRequire(import.meta.url)(output);
 }
 if(consumer==="probato-pr"){
  const sql="DROP TABLE secret_canary;\n";
  const filename="V001__remove.sql";
  await writeFile(join(temporary,filename),sql);
  await writeFile(join(temporary,"framework.json"),JSON.stringify({schemaVersion:1,kind:"framework-sql-export",framework:"flyway",engine:"postgresql",version:"16.16",entries:[{id:"1",path:filename,sha256:createHash("sha256").update(sql).digest("hex"),dependsOn:[]}]}));
  const actual=await dispatch(["exchange-probato-sarif",temporary,"framework.json","--include-source-paths"]);
  assert.equal(actual.stderr,"");
  assert.doesNotMatch(actual.stdout,/secret_canary/);
  const engine=new native.ReviewEngine([],"contract-fixture");
  const review=await engine.review({scope:{kind:"working",label:"Synthetic contract",headIsWorkingTree:true},repository:{name:"synthetic",root:temporary},files:[{path:filename,status:"modified",additions:1,deletions:0}],skipped:[]},{});
  const imported=native.importSarif(actual.stdout,review);
  assert.ok(imported.findings.length>0);
  assert.ok(imported.findings.every(f=>f.verification==="evidenced"&&f.attribution==="unknown"&&f.location.file===filename));
  assert.ok(imported.evidence.every(e=>e.kind==="static-analysis"));
  assert.equal(native.importSarif(actual.stdout,{...review,changedFiles:["another.sql"]}).findings.length,0);
 }else if(consumer==="noditrivo"){
  const row=native.createEvidence({analyzer:"sql",rule:"sql.drop-table",severity:"breaking",confidence:"high",file:"migrations/01.sql",subject:"secret-canary",location:"statement[1]"});
  assert.deepEqual(native.parseEvidence(row),row);
  await writeFile(join(temporary,"evidence.json"),JSON.stringify([row]));
  const actual=await dispatch(["exchange-native-import",temporary,"evidence.json","noditrivo"]);
  assert.equal(actual.stderr,"");assert.equal(JSON.parse(actual.stdout).metrics.breaking,1);
  assert.doesNotMatch(actual.stdout,/secret-canary/);
 }else if(consumer==="orquestivo"){
  const actual=await dispatch(["exchange-orquestivo-intent"]);
  assert.equal(actual.stderr,"");
  const parsed=native.parseIntentContract(actual.stdout);
  assert.equal(parsed.version,1);
  assert.equal(parsed.criteria.find(x=>x.kind==="min-coverage").percent,80);
 }else if(consumer==="vivativo"){
  for(const engine of ["postgresql","mysql","mariadb","sqlserver","mongodb"]){
   const actual=await dispatch(["exchange-vivativo-attach",engine]);
   assert.equal(actual.stderr,"");
   const service=native.parseManifest(actual.stdout).services.database;
   assert.equal(service.databaseEngine,engine);assert.equal(service.mode,"attach");assert.equal(service.exec,undefined);
   assert.equal(service.health.host,"127.0.0.1");
  }
 }else{
  const results=["status","media","headers","body","schema"].map(id=>({id:"declared-"+id,verdict:"PASS",reason:"matched"}));
  const body={schemaVersion:1,kind:"single-request",runId:"a".repeat(32),startedAt:1,finishedAt:2,contractSha256:"b".repeat(64),planSha256:"c".repeat(64),method:"GET",
   executionStatus:"completed",observation:{outcome:"observed",status:200,bytes:1},results,
   counts:{PASS:5,FAIL:0,INCONCLUSIVE:0,BLOCKED:0,SKIP:0,CANCELLED:0,UNSUPPORTED:0},verdict:"PASS",limitations:native.EVIDENCE_LIMITATIONS};
  const observed=native.validateEvidence({...body,digest:native.evidenceDigest(body)});
  await writeFile(join(temporary,"evidence.json"),JSON.stringify(observed));
  const actual=await dispatch(["exchange-native-import",temporary,"evidence.json","contractivo"]);
  assert.equal(actual.stderr,"");assert.equal(JSON.parse(actual.stdout).metrics.PASS,5);
  assert.equal(JSON.parse(actual.stdout).verdict,"INCONCLUSIVE");
 }
 verify();
 console.log(JSON.stringify({consumer,sourceSha:pin.sha,contract:"native-v1",result:"PASS"}));
}finally{await rm(temporary,{recursive:true,force:true});}
