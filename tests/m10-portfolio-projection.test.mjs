import test from "node:test";
import assert from "node:assert/strict";
import { projectEnterpriseCatalog,prepareEnterprisePortfolio } from "../dist/packages/adapters/src/enterprise-snapshot.js";
import { mkdtemp,realpath,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const d=c=>c.repeat(64),at="2026-12-04T00:00:00.000Z",project=d("f");
const mongo={schemaVersion:1,kind:"mongodb-metadata-projection",version:"8.0.0",scopeSha256:d("a"),coverage:"declared-complete",collections:[{identitySha256:d("b"),validatorSha256:null,optionsSha256:d("c"),indexes:[]}]};
const sql={schemaVersion:1,kind:"sqlserver-metadata-projection",version:"16.0.1000.6",scopeSha256:d("a"),coverage:"partial",objects:[{identitySha256:d("b"),definitionSha256:d("c"),dependencies:[]}],omissions:["BUSINESS_ROWS"]};
test("all six catalog families produce declared partial enterprise metadata",()=>{
 for(const [engine,value] of [["mongodb",mongo],["sqlserver",sql],...["mysql","mariadb","sqlite"].map((family,i)=>[family,{schemaVersion:1,family,version:["8.4.4","11.4.5","3.49.1"][i],scopeSha256:d("a"),sourceSha256:d("b"),objects:[],omissions:[]}]),["postgresql",{version:"16.16",scope:["private-canary"],tables:[]}]]){
  const projected=projectEnterpriseCatalog(value,project,"development",at);
  assert.equal(projected.engine,engine);
  assert.equal(projected.coverage,"partial");
  assert.doesNotMatch(JSON.stringify(projected),/private-canary/);
 }
});
test("portfolio preparation binds declared local snapshots and rejects duplicate and escaping files",async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),"persistivo-portfolio-")));
 try{
  await writeFile(join(root,"mongo.json"),JSON.stringify(mongo));
  await writeFile(join(root,"sql.json"),JSON.stringify(sql));
  const sources=["mongo.json","sql.json"].map(file=>({file,projectSha256:project,environment:"development",capturedAt:at}));
  const selection={schemaVersion:1,kind:"persistivo-enterprise-selection",sources};
  await writeFile(join(root,"selection.json"),JSON.stringify(selection));
  assert.equal((await prepareEnterprisePortfolio(root,"selection.json")).snapshots.length,2);
  await writeFile(join(root,"selection.json"),JSON.stringify({...selection,sources:[sources[0],sources[0]]}));
  await assert.rejects(prepareEnterprisePortfolio(root,"selection.json"));
  await writeFile(join(root,"selection.json"),JSON.stringify({...selection,sources:[{...sources[0],file:"../mongo.json"}]}));
  await assert.rejects(prepareEnterprisePortfolio(root,"selection.json"));
 }finally{await rm(root,{recursive:true,force:true});}
});
