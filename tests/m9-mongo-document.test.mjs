import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMongoDocuments } from "../dist/packages/adapters/src/mongo-document-analysis.js";
const scope="a".repeat(64);
const raw={version:"8.0.1",collections:[{name:"private-collection",options:{validationAction:"warn",validator:{$jsonSchema:{bsonType:"object",required:["private-field"],properties:{"private-field":{bsonType:"date",description:"secret-canary"}}}}},indexes:[{name:"private-index",key:{"private-field":{$numberInt:"1"}},expireAfterSeconds:{$numberLong:"3600"}}]}]};
test("metadata-only MongoDB document analysis redacts all identities, preserves TTL and warns about enforcement",()=>{
 const result=analyzeMongoDocuments(raw,scope);
 const collection=result.collections[0];
 assert.equal(collection.fields[1].required,true);
 assert.deepEqual(collection.fields[1].bsonTypes,["date"]);
 assert.equal(collection.indexes[0].ttlSeconds,3600);
 assert.equal(collection.indexes[0].columns[0].identitySha256,collection.fields[1].identitySha256);
 assert.deepEqual(collection.findings,["VALIDATION_NOT_ENFORCED","TTL_DELETION_POLICY"]);
 assert.equal(result.executable,false);
 assert.doesNotMatch(JSON.stringify(result),/private-|secret-canary/);
});
test("unsupported validators and invalid index bounds fail closed",()=>{
 const changed=structuredClone(raw);changed.collections[0].options.validator.$expr={};
 assert.equal(analyzeMongoDocuments(changed,scope).collections[0].validator,"partial");
 const duplicate=structuredClone(raw);duplicate.collections[0].indexes.push(duplicate.collections[0].indexes[0]);
 assert.throws(()=>analyzeMongoDocuments(duplicate,scope),/DUPLICATE_INDEX/);
});

test("MongoDB document policy identifies declared validator and index risks without raw metadata", async () => {
  const { compareMongoDocumentAnalysis } = await import("../dist/packages/core/src/mongodb-document-policy.js");
  const changed = structuredClone(raw);
  changed.collections[0].options.validator.$jsonSchema.properties["private-field"].bsonType = "string";
  changed.collections[0].indexes[0].expireAfterSeconds = { $numberLong: "60" };
  changed.collections[0].indexes[0].unique = true;
  const a = analyzeMongoDocuments(raw, scope), b = analyzeMongoDocuments(changed, scope);
  const report = compareMongoDocumentAnalysis(a, b);
  assert.ok(report.findings.some(f => f.code === "BSON_TYPE_CHANGE_REVIEW"));
  assert.ok(report.findings.some(f => f.code === "TTL_DELETION_REVIEW"));
  assert.ok(report.findings.some(f => f.code === "UNIQUENESS_PRECHECK_REQUIRED"));
  assert.equal(report.dependencies[0].status, "declared-field");
  assert.equal(report.verdict, "INCONCLUSIVE");
  assert.doesNotMatch(JSON.stringify(report), /private-|secret-canary/);
  assert.throws(() => compareMongoDocumentAnalysis(a, { ...b, scopeSha256:"b".repeat(64) }));
  assert.throws(() => compareMongoDocumentAnalysis(a, { ...b, executable:true }));
  assert.equal(compareMongoDocumentAnalysis(a,{...b,collections:[]}).findings[0].code,"COLLECTION_SCOPE_UNKNOWN");
  const { projectProductResult } = await import("../dist/packages/ui/src/product-result.js");
  for (const locale of ["en","es-AR","pt-BR"])
    assert.ok(projectProductResult(locale,"mongoMetadataCompare",report).tables[0].rows.some(r=>r[2]==="TTL_DELETION_REVIEW"));
});
test("CLI accepts document analysis projections and source capture envelopes but rejects mixed contracts",async()=>{
  const {mkdtemp,realpath,writeFile,rm}=await import("node:fs/promises");
  const {join}=await import("node:path");
  const {tmpdir}=await import("node:os");
  const {dispatch}=await import("../dist/packages/cli/src/commands.js");
  const root=await realpath(await mkdtemp(join(tmpdir(),"persistivo-mongo-policy-")));
  try {
    const analysis=analyzeMongoDocuments(raw,scope);
    await writeFile(join(root,"before.json"),JSON.stringify(analysis));
    await writeFile(join(root,"after.json"),JSON.stringify({kind:"m9-source-capture",engine:"mongodb",documentAnalysis:analysis}));
    const result=await dispatch(["mongodb-metadata-compare",root,"before.json","after.json"]);
    assert.equal(result.stderr,"");
    assert.equal(JSON.parse(result.stdout).kind,"mongodb-document-comparison");
    assert.equal(JSON.parse(result.stdout).executable,false);
    await writeFile(join(root,"after.json"),JSON.stringify({kind:"mongodb-metadata-projection"}));
    assert.equal((await dispatch(["mongodb-metadata-compare",root,"before.json","after.json"])).stdout,"");
  } finally { await rm(root,{recursive:true,force:true}); }
});
