import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdtemp,
  mkdir,
  realpath,
  rm,
  writeFile,
  readFile,
  lstat,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const exec = promisify(execFile);
const uri = (name) =>
  new URL("../dist/packages/adapters/src/" + name + ".js", import.meta.url)
    .href;
const core = new URL(
  "../dist/packages/core/src/relational-plan.js",
  import.meta.url,
).href;
const provisioner = `
import {createHash} from "node:crypto";
import {mkdir, writeFile, lstat} from "node:fs/promises";
import {join} from "node:path";
import {compileRelationalPlan} from ${JSON.stringify(core)};
import {createRelationalJournal} from ${JSON.stringify(uri("relational-journal"))};
import {recordRelationalProvision,relationalSqliteDirectoryIdentity} from ${JSON.stringify(uri("relational-ownership"))};
const root=process.argv[1], hash=v=>createHash("sha256").update(v).digest("hex");
const raw=JSON.stringify({schemaVersion:1,engine:"sqlite",version:"3.49.1",setup:[{kind:"create-table",table:"orders",columns:[{name:"id",type:"integer",primary:true,nullable:false}]}],up:[{kind:"insert",table:"orders",columns:["id"],values:[1]}],down:[],forward:[],beforeChecks:[{id:"before",kind:"count",table:"orders",expected:0}],afterChecks:[{id:"after",kind:"count",table:"orders",expected:1}]});
await writeFile(join(root,"plan.json"),raw);
const sourceSha256=hash(raw),planSha256=hash(JSON.stringify({sourceSha256,plan:compileRelationalPlan(JSON.parse(raw))}));
const j=await createRelationalJournal(root,"sqlite",planSha256);
await j.append({stage:"provision",phase:"start",targetSha256:null,statementSha256:null,result:null});
await j.append({stage:"provision",phase:"provision-intent",targetSha256:null,statementSha256:hash("pair"),result:null});
const dir=join(root,".persistivo-sqlite-crash");
await mkdir(dir,{mode:0o700});
const directory=await relationalSqliteDirectoryIdentity(dir);
await recordRelationalProvision(root,j.runId,sourceSha256,planSha256,{kind:"sqlite",directory,targets:[]});
const name=join(dir,"origin.db");
await writeFile(name,"synthetic",{flag:"wx",mode:0o600});
const s=await lstat(name,{bigint:true});
await recordRelationalProvision(root,j.runId,sourceSha256,planSha256,{kind:"sqlite",directory,targets:[{name,dev:String(s.dev),ino:String(s.ino)}]});
console.log(j.runId);
process.exit(0);
`;
const recoverer = `
import {recoverRelationalOwnership} from ${JSON.stringify(uri("relational-ownership"))};
const [root,runId,action]=process.argv.slice(1);
const controller=new AbortController();
const report=await recoverRelationalOwnership({root,file:"plan.json",runId,current:()=>true,signal:controller.signal,approve:async(review)=>{
 if(action==="cancel") controller.abort();
 if(action==="tamper") review.details.action="changed";
 return action!=="deny";
}});
console.log(JSON.stringify(report));
`;
test(
  "abrupt provisioning exit requires new consent and preserves unknown residue",
  { skip: process.platform === "win32" },
  async () => {
    const base = await mkdtemp(join(await realpath(tmpdir()), "m3-recovery-"));
    const root = join(base, "root"),
      home = join(base, "home");
    await mkdir(root, { mode: 0o700 });
    await mkdir(home, { mode: 0o700 });
    const child = (code, args) =>
      exec(process.execPath, ["--input-type=module", "-e", code, ...args], {
        env: { ...process.env, HOME: home },
      });
    try {
      const id = (await child(provisioner, [root])).stdout.trim();
      assert.match(id, /^[a-f0-9]{32}$/);
      const target = join(root, ".persistivo-sqlite-crash", "origin.db");
      for (const action of ["deny", "cancel", "tamper"]) {
        await assert.rejects(
          child(recoverer, [root, id, action]),
          /OWNERSHIP_RECOVERY_(DENIED|STALE)/,
        );
        assert.equal(await readFile(target, "utf8"), "synthetic");
      }
      const extra = join(root, ".persistivo-sqlite-crash", "unknown.db");
      await writeFile(extra, "not-owned");
      await assert.rejects(
        child(recoverer, [root, id, "allow"]),
        /OWNERSHIP_UNVERIFIED_RESIDUAL/,
      );
      assert.equal(await readFile(extra, "utf8"), "not-owned");
      await rm(extra);
      const report = JSON.parse(
        (await child(recoverer, [root, id, "allow"])).stdout,
      );
      assert.equal(report.outcome, "PARTIAL");
      assert.equal(report.removed, 1);
      assert.equal(report.residualUnknown, true);
      assert.equal(report.resumeAuthorized, false);
      await assert.rejects(lstat(target), { code: "ENOENT" });
      assert.ok(
        (await readdir(root)).includes("relational-cleanup-" + id + ".json"),
      );
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  },
);

test(
  "Windows interrupted cleanup does not grant private ownership authority",
  { skip: process.platform !== "win32" },
  async () => {
    const { privateStore } = await import(
      "../dist/packages/adapters/src/workspace-owned-recovery.js"
    );
    await assert.rejects(privateStore(), /OWNERSHIP_STORE_LINUX_REQUIRED/);
  },
);
