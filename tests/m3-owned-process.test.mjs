import test from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { mkdtemp, realpath, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withOwnedRun } from "../dist/packages/adapters/src/owned-run.js";
const module = new URL("../dist/packages/adapters/src/owned-run.js", import.meta.url).href;
const exec = promisify(execFile);
test("a separate process cannot enter an active owned run", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-process-"));
  try {
    await withOwnedRun(root, async () => {
      const code = 'import {withOwnedRun} from ' + JSON.stringify(module) +
        '; await withOwnedRun(process.argv[1], async()=>console.log("ENTERED"));';
      await assert.rejects(exec(process.execPath, ["--input-type=module", "-e", code, root]), /OWNED_RUN_BUSY/);
    });
    assert.deepEqual(await readdir(root), []);
  } finally { await rm(root, {recursive:true, force:true}); }
});
test("a dead process claim never authorizes cleanup and does not prevent explicit recovery", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-crash-"));
  try {
    const code = 'import {withOwnedRun} from ' + JSON.stringify(module) +
      '; await withOwnedRun(process.argv[1], async()=>process.exit(0));';
    const child = spawn(process.execPath, ["--input-type=module", "-e", code, root], {stdio:"ignore"});
    const [status] = await once(child, "exit");
    assert.equal(status, 0);
    assert.equal((await readdir(root)).length, 1);
    assert.equal(await withOwnedRun(root, async()=>42), 42);
    assert.equal((await readdir(root)).length, 1);
  } finally { await rm(root, {recursive:true, force:true}); }
});
