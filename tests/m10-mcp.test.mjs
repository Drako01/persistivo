import test from "node:test";
import assert from "node:assert/strict";
import {createMcpHandler} from "../dist/packages/cli/src/mcp.js";
import {projectProductResult} from "../dist/packages/ui/src/product-result.js";
test("MCP is explicit, read-only, initialized and rejects path escape",async()=>{
 const h=createMcpHandler(".");
 const request=(method,params={},id=1)=>h({jsonrpc:"2.0",id,method,params});
 assert.equal((await request("tools/list")).error.code,-32002);
 assert.equal((await request("initialize",{protocolVersion:"2025-03-26"})).result.serverInfo.name,"persistivo");
 assert.equal(await h({jsonrpc:"2.0",method:"notifications/initialized"}),undefined);
 assert.deepEqual((await request("tools/list")).result.tools.map(t=>t.name),["persistivo_enterprise_review"]);
 assert.equal((await request("tools/call",{name:"persistivo_enterprise_review",arguments:{portfolio:"../secret.json",policy:"policy.json"}})).result.isError,true);
 assert.equal((await request("tools/call",{name:"execute",arguments:{}})).result.isError,true);
 assert.equal((await request("resources/read")).error.code,-32601);
});
test("enterprise review appears in all locales without displaying arbitrary strings",()=>{
 for(const locale of ["en","es-AR","pt-BR"]){
  const p=projectProductResult(locale,"enterpriseReview",{kind:"persistivo-enterprise-review",verdict:"BLOCKED",
   projects:1,health:[{projectSha256:"a".repeat(64),engine:"mongodb",environment:"production",critical:1,drift:0,verdict:"BLOCKED",secret:"CANARY"}]});
  assert.equal(p.tables[0].rows.length,1);assert.doesNotMatch(JSON.stringify(p),/CANARY/);
 }
});

test("bounded MCP framing rejects oversized and incomplete requests without retaining their content",async()=>{
 const {mcpFrames}=await import("../dist/packages/cli/src/mcp.js");
 async function* chunks(){yield Buffer.from("abc");yield Buffer.from("def\n");yield Buffer.alloc(70000,65);yield Buffer.from("\nvalid\nincomplete");}
 const frames=[];
 for await(const value of mcpFrames(chunks()))frames.push(value===null?null:value.toString());
 assert.deepEqual(frames,["abcdef",null,"valid",null]);
});
