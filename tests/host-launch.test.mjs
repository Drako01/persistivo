import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("host smoke clears inherited Electron Node mode only in the child environment", async () => {
  const root = await mkdtemp(join(tmpdir(), "persistivo-launch-test-"));
  try {
    const marker = join(root, "launch.json"),
      hook = join(root, "spawn.cjs");
    await writeFile(
      hook,
      `
const cp = require("node:child_process");
const {EventEmitter} = require("node:events");
cp.spawn = (_exe, args, options) => {
  require("node:fs").writeFileSync(process.env.PERSISTIVO_LAUNCH_MARKER, JSON.stringify({
    childNodeMode: Object.hasOwn(options.env, "ELECTRON_RUN_AS_NODE"),
    parentNodeMode: process.env.ELECTRON_RUN_AS_NODE,
    shell: options.shell,
    hasProfile: args.includes("--user-data-dir"),
    hasWorkspace: args.at(-1).endsWith("workspace")
  }));
  const child = new EventEmitter(); process.nextTick(() => child.emit("close", 0)); return child;
};
require("node:module").syncBuiltinESMExports();
`,
    );
    const result = spawnSync(
      process.execPath,
      [
        "--require",
        hook,
        fileURLToPath(
          new URL("../tools/vscode/run-host-smoke.mjs", import.meta.url),
        ),
        process.execPath,
      ],
      {
        encoding: "utf8",
        timeout: 10000,
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: "1",
          PERSISTIVO_LAUNCH_MARKER: marker,
        },
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(await readFile(marker, "utf8")), {
      childNodeMode: false,
      parentNodeMode: "1",
      shell: false,
      hasProfile: true,
      hasWorkspace: true,
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
