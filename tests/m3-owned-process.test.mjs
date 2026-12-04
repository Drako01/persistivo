import test from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import {
  mkdtemp,
  realpath,
  rm,
  readdir,
  writeFile,
  rename,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  withOwnedRun,
  verifyOwnedRun,
} from "../dist/packages/adapters/src/owned-run.js";
const module = new URL(
  "../dist/packages/adapters/src/owned-run.js",
  import.meta.url,
).href;
const exec = promisify(execFile);
test("a separate process cannot enter an active owned run", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-process-"));
  try {
    await withOwnedRun(root, async () => {
      const code =
        "import {withOwnedRun} from " +
        JSON.stringify(module) +
        '; await withOwnedRun(process.argv[1], async()=>console.log("ENTERED"));';
      await assert.rejects(
        exec(process.execPath, ["--input-type=module", "-e", code, root]),
        /OWNED_RUN_BUSY/,
      );
    });
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("a dead process claim never authorizes cleanup and does not prevent explicit recovery", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-crash-"));
  try {
    const code =
      "import {withOwnedRun} from " +
      JSON.stringify(module) +
      "; await withOwnedRun(process.argv[1], async()=>process.exit(0));";
    const child = spawn(
      process.execPath,
      ["--input-type=module", "-e", code, root],
      { stdio: "ignore" },
    );
    const [status] = await once(child, "exit");
    assert.equal(status, 0);
    assert.equal((await readdir(root)).length, 1);
    assert.equal(await withOwnedRun(root, async () => 42), 42);
    assert.equal((await readdir(root)).length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("replacement of a live claim blocks effects and is never unlinked by its former owner", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "m3-claim-replaced-"),
  );
  try {
    let claim;
    await assert.rejects(
      withOwnedRun(root, async () => {
        claim = (await readdir(root))[0];
        await verifyOwnedRun(root);
        await rename(join(root, claim), join(root, "original.lock"));
        await writeFile(join(root, claim), "foreign");
        await assert.rejects(verifyOwnedRun(root), /OWNED_RUN_CLAIM_CHANGED/);
      }),
      /OWNED_RUN_CLAIM_CHANGED/,
    );
    assert.ok((await readdir(root)).includes(claim));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
