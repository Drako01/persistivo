import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,realpath,rm,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {activate} from "../dist/packages/extension/src/host.js";
import {writeProductSmokeFixture} from "../tools/vscode/product-smoke-fixture.mjs";
function host(root){
 const commands=new Map(),answers=[],choices=[],docs=[],secrets=new Map();
 let receive;
 const folder={name:"fixture",uri:{scheme:"file",fsPath:root,toString:()=>"file:fixture"}};
 const disposable=()=>({dispose(){}});
 const panel={title:"",webview:{html:"",onDidReceiveMessage:f=>{receive=f;return disposable();}},reveal(){},onDidDispose:disposable,dispose(){}};
 const vscode={ViewColumn:{One:1,Beside:2},env:{language:"en"},workspace:{
  isTrusted:true,workspaceFolders:[folder],getConfiguration:()=>({get:()=>"en"}),
  onDidChangeWorkspaceFolders:disposable,onDidGrantWorkspaceTrust:disposable,onDidChangeConfiguration:disposable,
  openTextDocument:async value=>{docs.push(value);return value;}
 },window:{
  createTreeView:()=>({visible:false,onDidChangeVisibility:disposable,dispose(){}}),createWebviewPanel:()=>panel,
  showInputBox:async options=>answers.length?answers.shift():options.value,
  showQuickPick:async options=>{const chosen=choices.shift();return typeof chosen==="number"?options[chosen]:chosen;},
  showInformationMessage:async(_message,_options,yes)=>yes,
  showTextDocument:async value=>value
 },commands:{registerCommand:(id,f)=>{commands.set(id,f);return disposable();}}};
 activate(vscode,{subscriptions:[],secrets:{get:async key=>secrets.get(key),store:async(key,value)=>{secrets.set(key,value);},delete:async key=>{secrets.delete(key);}}});
 return {panel,answers,choices,docs,secrets,execute:id=>commands.get(id)(),send:(action,extra={})=>receive({action,nonce:panel.webview.html.match(/nonce:"([a-f0-9]{32})"/)?.[1],...extra})};
}
test("host dispatch analyzes the real isolated project and previews only bounded redacted results",async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),"persistivo-host-flow-")));
 try{
  await writeProductSmokeFixture(root);const h=host(root),report=await h.execute("persistivo.analyzeSelectedProject");
  assert.equal(report.migrations,2);assert.equal(report.engine,"sqlite");assert.equal(report.executable,false);
  assert.ok(h.panel.webview.html.includes("sqlite 3.49.1"));assert.ok(h.panel.webview.html.includes("Critical risks"));
  h.choices.push("json");await h.send("exportProduct");const doc=JSON.parse(h.docs.at(-1).content);
  assert.equal(doc.kind,"product-display-summary");assert.equal(doc.release,"INCONCLUSIVE");
  assert.ok(!h.docs.at(-1).content.includes("DROP TABLE"));
  const profile={schemaVersion:1,kind:"postgresql-metadata-source",host:"localhost",ip:"127.0.0.1",port:5432,database:"sample",role:"metadata_reader",scope:"public",version:"16.16",caFile:"root.pem",caSha256:"a".repeat(64),clientSha256:"b".repeat(64)};
  await writeFile(join(root,"postgres-source.json"),JSON.stringify(profile));
  h.answers.push("postgres-source.json","CANARY_PASSWORD");h.choices.push(0);await h.send("manageCredential");
  assert.deepEqual([...h.secrets.values()],["CANARY_PASSWORD"]);assert.ok(!h.panel.webview.html.includes("CANARY_PASSWORD"));
  h.answers.push("postgres-source.json");h.choices.push(1);await h.send("manageCredential");assert.equal(h.secrets.size,0);
  assert.ok(!String(await readFile(join(root,"postgres-source.json"))).includes("CANARY_PASSWORD"));
 }finally{await rm(root,{recursive:true,force:true});}
});
