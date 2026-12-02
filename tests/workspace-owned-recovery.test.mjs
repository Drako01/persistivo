import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  rm,
  writeFile,
  readFile,
  lstat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { verifyCleanupTarget } from "../dist/packages/adapters/src/workspace-owned-recovery.js";
import {
  config,
  container,
  id,
  image,
  owner,
} from "./runtime-test-fixtures.mjs";

test("recovery cleanup requires exact ownership, image, ID and isolation", () => {
  const target = { id, imageId: image, nonce: owner };
  assert.equal(verifyCleanupTarget(container(), target, config), true);
  for (const altered of [
    { ...target, id: "e".repeat(64) },
    { ...target, imageId: "sha256:" + "e".repeat(64) },
    { ...target, nonce: "e".repeat(64) },
  ]) {
    assert.equal(verifyCleanupTarget(container(), altered, config), false);
  }
  const unsafe = container();
  unsafe[0].Mounts.push({ Type: "bind", Destination: "/host" });
  assert.equal(verifyCleanupTarget(unsafe, target, config), false);
});

test(
  "private ownership receipt is exclusive, mode restricted and active PID blocks recovery",
  { skip: process.platform !== "linux" },
  async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "persistivo-owner-test-")),
    );
    try {
      const draft = await readFile(
        new URL("../fixtures/rehearsal-draft.json", import.meta.url),
        "utf8",
      );
      await writeFile(join(root, "draft.json"), draft);
      const moduleUrl = new URL(
        "../dist/packages/adapters/src/workspace-owned-recovery.js",
        import.meta.url,
      ).href;
      const preflightUrl = new URL(
        "../dist/packages/adapters/src/runtime-preflight.js",
        import.meta.url,
      ).href;
      const code = `import assert from "node:assert/strict";
import {ownershipRecorder,recoverOwnedWorkspace} from ${JSON.stringify(moduleUrl)};
import {loadRuntimeConfig} from ${JSON.stringify(preflightUrl)};
const root=process.argv[1],runId="a".repeat(32),{configSha256}=await loadRuntimeConfig(root,"draft.json");
const record=await ownershipRecorder(root,runId,configSha256);
const target={id:"a".repeat(64),imageId:"sha256:"+"b".repeat(64),nonce:"d".repeat(64)};
await record("runtime",target,"c".repeat(64),"e".repeat(64));
await assert.rejects(record("runtime",target,"c".repeat(64),"e".repeat(64)),/EEXIST/);
await assert.rejects(recoverOwnedWorkspace({root,draft:"draft.json",runId,side:"runtime",approve:async()=>{throw Error("UNEXPECTED_APPROVAL")},current:()=>true,cancelled:()=>false}),/OWNERSHIP_RECEIPT_BLOCKED/);`;
      await promisify(execFile)(
        process.execPath,
        ["--input-type=module", "-e", code, root],
        { env: { ...process.env, HOME: root }, timeout: 10000 },
      );
      const dir = join(root, ".persistivo-ownership"),
        file = join(dir, "a".repeat(32) + "-runtime.json");
      assert.equal((await lstat(dir)).mode & 0o777, 0o700);
      assert.equal((await lstat(file)).mode & 0o777, 0o600);
      assert.equal(JSON.parse(await readFile(file, "utf8")).side, "runtime");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
