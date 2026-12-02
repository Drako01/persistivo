import test from "node:test";
import assert from "node:assert/strict";
import {Script} from "node:vm";
import {panelClient} from "../dist/packages/ui/src/panel-client.js";
import {render} from "../dist/packages/ui/src/panel.js";
test("client is valid JavaScript and keeps a closed nonce envelope",()=>{
 const nonce="a".repeat(32),source=panelClient(nonce);
 assert.doesNotThrow(()=>new Script(source));assert.ok(source.includes('nonce:"'+nonce+'"'));
 assert.ok(source.includes("ArrowLeft"));assert.ok(source.includes("preventScroll:true"));assert.ok(!source.includes("innerHTML"));assert.throws(()=>panelClient("bad"));
 const html=render("en",{kind:"idle"},nonce,{navigation:{filter:"schema",search:"abc"}});
 assert.ok(html.includes('data-initial-filter="schema"'));assert.ok(html.includes('id="operation-status" tabindex="-1"'));assert.ok(html.includes('id="review-output"'));
});
