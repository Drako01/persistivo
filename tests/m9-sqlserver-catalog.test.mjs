import test from "node:test";
import assert from "node:assert/strict";
import { compareSqlServerCatalogs,parseSqlServerCatalog } from "../dist/packages/core/src/sqlserver-catalog.js";
const d=c=>c.repeat(64);
const snapshot={schemaVersion:1,kind:"sqlserver-metadata-projection",version:"16.0.1000.6",scopeSha256:d("f"),coverage:"declared-complete",omissions:["BUSINESS_ROWS","RAW_NAMES"],objects:[
 {identitySha256:d("a"),definitionSha256:d("b"),dependencies:[]},
 {identitySha256:d("c"),definitionSha256:d("d"),dependencies:[d("a")]}
]};
test("SQL Server catalog drift preserves scope and transitive dependency impact",()=>{
 const modified=structuredClone(snapshot);modified.objects[0].definitionSha256=d("e");
 const report=compareSqlServerCatalogs(snapshot,modified);
 assert.deepEqual(report.changes[0].components,["DEFINITION"]);
 assert.deepEqual(report.impacted,[d("a"),d("c")]);
 assert.equal(report.executable,false);
 assert.equal(compareSqlServerCatalogs(snapshot,{...snapshot,coverage:"partial",objects:[]}).changes[0].kind,"UNKNOWN");
 assert.throws(()=>compareSqlServerCatalogs(snapshot,{...snapshot,scopeSha256:d("e")}));
 assert.throws(()=>parseSqlServerCatalog({...snapshot,objects:[snapshot.objects[0],snapshot.objects[0]]}));
});
