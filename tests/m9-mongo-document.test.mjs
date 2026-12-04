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
