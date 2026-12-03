import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("noninteractive runtime without explicit approval transport stays blocked", async () => {
  const root = await mkdtemp(join(tmpdir(), "persistivo-m3-cli-"));
  try {
    await writeFile(join(root, "plan.json"), "{}");
    const child = spawn(process.execPath, [
      "dist/packages/cli/src/main.js",
      "relational-rehearse",
      root,
      "plan.json",
    ]);
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.stdin.end();
    const code = await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    assert.equal(code, 4);
    assert.match(stderr, /INTERACTIVE_APPROVAL_REQUIRED/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
