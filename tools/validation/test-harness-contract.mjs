import { consumerPins } from "./consumer-pins.mjs";
// Actual pinned Harness Python runner, without modifying the IDE repository,
// launching an agent, changing MCP permissions, or invoking provider APIs.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { dispatch } from "../../dist/packages/cli/src/commands.js";
import { prepareOrganizationPolicy } from "../../dist/packages/adapters/src/enterprise-policy.js";

const [checkout,python,...rest]=process.argv.slice(2);
if(!checkout||!python||rest.length)throw Error("Usage: test-harness-contract TRUSTED_IDE_CHECKOUT TRUSTED_PYTHON");
const root=await realpath(checkout),interpreter=await realpath(python);
const expected=consumerPins["armotusitio-ide-harness"];
const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",timeout:10000}).trim();
const verify=()=>{assert.equal(git("rev-parse","HEAD"),expected);assert.equal(git("status","--porcelain"),"");};
verify();
const fixture=await realpath(await mkdtemp(join(tmpdir(),"persistivo-harness-")));
try{
 const policy=prepareOrganizationPolicy({schemaVersion:1,kind:"persistivo-organization-policy-draft",maxCritical:0,maxHigh:0,maxDrift:0,requireComplete:true});
 const portfolio={schemaVersion:1,kind:"persistivo-enterprise-portfolio",snapshots:[{
   schemaVersion:1,kind:"persistivo-enterprise-snapshot",projectSha256:"a".repeat(64),scopeSha256:"b".repeat(64),engine:"sqlite",version:"3.49.1",environment:"development",capturedAt:"2026-12-04T00:00:00.000Z",coverage:"partial",objects:[],findings:[]}]};
 await writeFile(join(fixture,"enterprise-portfolio.json"),JSON.stringify(portfolio));
 await writeFile(join(fixture,"organization-policy.json"),JSON.stringify(policy));
 const preview=await dispatch(["mcp-harness-config",fixture]);
 assert.equal(preview.stderr,"");
 const config=JSON.parse(preview.stdout);
 assert.equal(config.activationRequired,true);
 assert.equal(config.readOnlyAgentPolicy,"preserve-host-policy");
 assert.deepEqual(config.config.mcpServers.persistivo,config.vscodeConfig.servers.persistivo);
 const frames=[
  {jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"harness-fixture",version:"1"}}},
  {jsonrpc:"2.0",method:"notifications/initialized"},
  {jsonrpc:"2.0",id:2,method:"tools/list"},
  {jsonrpc:"2.0",id:3,method:"tools/call",params:{name:"persistivo_enterprise_review",arguments:{portfolio:"enterprise-portfolio.json",policy:"organization-policy.json"}}},
  {jsonrpc:"2.0",id:4,method:"tools/call",params:{name:"persistivo_enterprise_review",arguments:{portfolio:"../secret.json",policy:"organization-policy.json"}}},
  {jsonrpc:"2.0",id:5,method:"tools/call",params:{name:"persistivo_enterprise_gate",arguments:{portfolio:"enterprise-portfolio.json",policy:"organization-policy.json"}}},
 ];
 const program=[
  "import sys,json,pathlib",
  "sys.path.insert(0,str(pathlib.Path.cwd()/'.harness'))",
  "from core.config import workspace",
  "from core.runner import spawn_run",
  "from core.adapters import claude_args",
  "from core.security import command_policy",
  "data=json.load(sys.stdin)",
  "server=data['server']",
  "gate=data['gate']",
  "command_policy(gate[0],gate[1:],trusted=True)",
  "readonly=claude_args(True)",
  "assert '--strict-mcp-config' in readonly and '{\"mcpServers\":{}}' in readonly",
  "with workspace(data['fixture']):",
  "    result=spawn_run(server['command'],server['args'],{'input':data['frames'],'timeoutMs':30000,'outputLimitBytes':1048576,'structured':True,'raw':True,'persist':False,'trusted':True})",
  "    check=spawn_run(gate[0],gate[1:],{'timeoutMs':30000,'outputLimitBytes':65536,'structured':True,'raw':True,'persist':False,'trusted':True})",
  "print(json.dumps({'mcp':result,'gate':check}))"
 ].join("\n");
 const result=spawnSync(interpreter,["-B","-I","-c",program],{cwd:root,encoding:"utf8",timeout:75000,maxBuffer:2*1024*1024,
   env:{...process.env,HARNESS_IGNORE_ENV_FILE:"1",PYTHONDONTWRITEBYTECODE:"1"},
   input:JSON.stringify({server:config.config.mcpServers.persistivo,gate:config.verification,fixture,frames:frames.map(v=>JSON.stringify(v)).join("\n")+"\n"})});
 assert.equal(result.status,0,"native Harness runner failed");
 const actual=JSON.parse(result.stdout);
 assert.equal(actual.mcp.code,0);
 const replies=actual.mcp.out.trim().split("\n").map(line=>JSON.parse(line));
 assert.deepEqual(replies.map(r=>r.id),[1,2,3,4,5]);
 assert.equal(replies[0].result.serverInfo.name,"persistivo");
 assert.equal(replies[1].result.tools[0].name,"persistivo_enterprise_review");
 const review=JSON.parse(replies[2].result.content[0].text);
 assert.equal(review.verdict,"BLOCKED");
 assert.equal(review.release,"INCONCLUSIVE");
 assert.equal(replies[3].result.isError,true);
 assert.equal(actual.gate.code,1);
 const gate=JSON.parse(actual.gate.out);
 assert.equal(gate.verdict,"BLOCKED");
 assert.equal(gate.publicationAuthorized,false);
 assert.deepEqual(JSON.parse(replies[4].result.content[0].text),gate);
 verify();
 console.log(JSON.stringify({consumer:"armotusitio-ide-harness",sourceSha:expected,runner:"native-python",mcp:"PASS",gate:"PASS",providerInvocation:false}));
}finally{await rm(fixture,{recursive:true,force:true});}
