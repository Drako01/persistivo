import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, readdir, lstat, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publishPrivateReceipt } from "../dist/packages/adapters/src/private-receipt-publication.js";

test("private receipt publication is immutable, single-linked and never overwrites", {skip: process.platform === "win32"}, async () => {
  const dir = await mkdtemp(join(await realpath(tmpdir()), "m3-private-"));
  try {
    const store = { dir, verify: async () => { assert.equal(await realpath(dir),dir); } };
    const name = "receipt.json";
    await publishPrivateReceipt(store,name,'{"original":true}\n');
    await assert.rejects(publishPrivateReceipt(store,name,'{"replacement":true}\n'), {code:"EEXIST"});
    const info = await lstat(join(dir,name));
    assert.equal(info.nlink,1);
    assert.equal(info.mode & 0o077,0);
    assert.equal(await readFile(join(dir,name),"utf8"),'{"original":true}\n');
    assert.deepEqual(await readdir(dir),[name]);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
