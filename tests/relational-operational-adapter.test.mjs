import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveRelationalAdapter} from "../dist/packages/adapters/src/relational-operational-adapter.js";
test("operational adapters have distinct identities and explicit version support",()=>{
 const mysql=resolveRelationalAdapter("mysql"),maria=resolveRelationalAdapter("mariadb"),sqlite=resolveRelationalAdapter("sqlite");
 assert.notEqual(mysql,maria);assert.notEqual(mysql.describe("8.4.4").family,maria.describe("11.4.5").family);
 assert.equal(mysql.describe("11.4.5").versionStatus,"unknown");assert.equal(sqlite.describe("3.49.1").versionStatus,"candidate");
 assert.throws(()=>resolveRelationalAdapter("mongodb"),/RELATIONAL_ADAPTER_UNSUPPORTED/);
});
test("adapter kind mismatches fail before accessing workspace or Docker",async()=>{
 await assert.rejects(resolveRelationalAdapter("mysql").capture({kind:"sqlite",root:"not-accessed",file:"source.db"}),/SERVER_SOURCE_KIND/);
 await assert.rejects(resolveRelationalAdapter("sqlite").rehearse({plan:{engine:"mysql"}}),/SQLITE_ADAPTER_BINDING/);
 await assert.rejects(resolveRelationalAdapter("mariadb").rehearse({plan:{engine:"mysql"}}),/SERVER_ADAPTER_BINDING/);
});

test("all engines resolve through a common operational registry without aliasing MariaDB",async()=>{
 const {resolveOperationalEngine}=await import("../dist/packages/adapters/src/engine-operational-adapter.js");
 const families=["postgresql","mysql","mariadb","sqlite"];
 const adapters=families.map(resolveOperationalEngine);
 assert.deepEqual(adapters.map(a=>a.family),families);
 assert.equal(new Set(adapters).size,4);
 for(const a of adapters)for(const key of ["describe","rehearse","capture","recovery","evidence"])assert.equal(typeof a[key],"function");
 assert.throws(()=>resolveOperationalEngine("mongodb"),/UNSUPPORTED_ENGINE/);
});
