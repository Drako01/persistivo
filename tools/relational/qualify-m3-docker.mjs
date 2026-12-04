// Owner qualification runner. No image pulls, no prune, no release mutation.
// Each digest must refer to an already verified official image.
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root=fileURLToPath(new URL("../..",import.meta.url));
const [postgres,mysql,mariadb]=process.argv.slice(2);
assert.equal(process.platform,"linux");
assert.notEqual(process.getuid(),0);
assert.equal(process.argv.length,5);
for(const digest of [postgres,mysql,mariadb])assert.match(digest??"",/^sha256:[a-f0-9]{64}$/);
const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",timeout:10000}).trim();
const sha=git("rev-parse","HEAD");
assert.equal(git("status","--porcelain"),"","CLEAN_SHA_REQUIRED");
const run=(script,...args)=>{
  console.log("M3_QUALIFY",sha,script,...args);
  const r=spawnSync(process.execPath,[join(root,script),...args],{cwd:root,stdio:"inherit",shell:false,timeout:900000});
  if(r.error)throw r.error;
  assert.equal(r.status,0,script+" "+args.join(" "));
  assert.equal(git("rev-parse","HEAD"),sha);
  assert.equal(git("status","--porcelain"),"");
};
run("tools/postgres/test-fixed-sql.mjs");
run("tools/postgres/test-workspace-real.mjs","16.16",postgres);
run("tools/relational/test-server-real.mjs","mysql","8.4.4",mysql);
run("tools/relational/test-server-real.mjs","mariadb","11.4.5",mariadb);
for(const [engine,version,digest] of [["postgresql","16.16",postgres],["mysql","8.4.4",mysql],["mariadb","11.4.5",mariadb]]){
  run("tools/relational/test-abrupt-provisioning.mjs",engine,version,digest);
  for(const mode of ["first","second"])run("tools/relational/test-lost-create-reply.mjs",engine,version,digest,mode);
}
console.log("M3_DOCKER_MATRIX=PASS SOURCE_SHA="+sha);
// TLS source qualification and installed VSIX remain separate gates.
