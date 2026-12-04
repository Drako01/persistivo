import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, readFile, writeFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { sealM5Report } from "../dist/packages/core/src/m5-evidence.js";
import { previewM5Archive, storeM5Archive, m5History } from "../dist/packages/adapters/src/m5-history.js";
const h = c => c.repeat(64);
const report = root => sealM5Report({schemaVersion:2,kind:"persistivo-run-evidence",runId:"a".repeat(32),projectSha256:createHash("sha256").update(root).digest("hex"),engine:"sqlite",version:"3.49.1",configSha256:h("a"),sourceSha256:h("b"),fixtureSha256:h("c"),planSha256:h("d"),scopeSha256:h("e"),policySha256:h("f"),adapterVersion:"m5-v1",targetKind:"owned-disposable",startedAt:"2026-12-04T10:00:00.000Z",finishedAt:"2026-12-04T10:01:00.000Z",journalSha256:h("1"),executionStatus:"COMPLETED",outcome:"PASS",cleanup:"CLEANED",recovery:"VERIFIED",assertions:[{identitySha256:h("2"),semanticSha256:h("3"),sourceSha256:h("b"),expected:1,actual:1,verdict:"PASS"}],findings:[],observations:[],omissions:[]});
test("explicit archive approval, no overwrite, bounded filter and corruption",async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),"persistivo-m5-")));
 try {
  const e=report(root), p=await previewM5Archive(root,e);
  await assert.rejects(storeM5Archive(root,e,h("0")),/APPROVAL/);
  await assert.rejects(storeM5Archive(root,e,p.approvalSha256,()=>false),/APPROVAL/);
  const stored=await storeM5Archive(root,e,p.approvalSha256);
  assert.equal(stored.saved,true);
  assert.equal((await m5History(root,e.sha256.slice(0,10))).rows.length,1);
  assert.equal((await m5History(root)).partial,false);
  const path=join(root,p.filename);
  const original=await readFile(path,"utf8");
  await assert.rejects(storeM5Archive(root,e,p.approvalSha256));
  assert.equal(await readFile(path,"utf8"),original);
  await writeFile(path,"broken");
  const review=await m5History(root);
  assert.equal(review.partial,true);
  assert.equal(review.rows[0].status,"CORRUPT");
  assert.equal(await readFile(path,"utf8"),"broken");
 } finally {await rm(root,{recursive:true,force:true});}
});
test("foreign project rejected; symlink is never followed",{skip:process.platform==="win32"},async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),"persistivo-m5-")));
 try {
  const other=join(root,"original.json"), e=report(root);
  await writeFile(other,"CANARY");
  const p=await previewM5Archive(root,e);
  await symlink(other,join(root,p.filename));
  assert.equal((await m5History(root)).partial,true);
  await assert.rejects(storeM5Archive(root,e,p.approvalSha256),/RETENTION/);
  assert.equal(await readFile(other,"utf8"),"CANARY");
  await assert.rejects(previewM5Archive(root,report(root+"/other")),/PROJECT/);
 } finally {await rm(root,{recursive:true,force:true});}
});
