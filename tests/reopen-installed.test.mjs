import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  realpath,
  writeFile,
  readFile,
  lstat,
  rm,
  symlink,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { zip, fixture, manifest } from "./vsix-fixture.mjs";

const repo = await realpath(fileURLToPath(new URL("..", import.meta.url)));
const script = join(repo, "tools", "vscode", "reopen-installed.mjs");
for (const linked of [null, "user", "workspace"]) {
  test(
    "reopen " +
      (linked
        ? "rejects linked " + linked + " before editor launch"
        : "accepts canonical profile directories"),
    async () => {
      await mkdir(join(repo, "dist"), { recursive: true });
      const root = await realpath(
        await mkdtemp(join(repo, "dist", "persistivo-ui-")),
      );
      const external = await realpath(
        await mkdtemp(join(repo, "dist", "reopen-external-")),
      );
      try {
        const sentinel = join(external, "owner.txt");
        await writeFile(sentinel, "preserved");
        for (const name of ["user", "workspace"]) {
          if (linked === name)
            await symlink(
              external,
              join(root, name),
              process.platform === "win32" ? "junction" : "dir",
            );
          else await mkdir(join(root, name));
        }
        const entries = fixture();
        await writeFile(join(root, "candidate.vsix"), zip(entries));
        const installed = join(
          root,
          "extensions",
          "armotusitio.persistivo-" + manifest.version,
        );
        for (const [name, bytes] of entries) {
          if (!name.startsWith("extension/")) continue;
          const path = join(installed, name.slice("extension/".length));
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, bytes);
        }
        const hook = join(root, "spawn-hook.cjs"),
          marker = join(root, "spawn.json");
        // Only intercept process creation. All profile, ZIP and installed-byte checks are real.
        await writeFile(
          hook,
          `const cp = require("node:child_process");
const { EventEmitter } = require("node:events");
cp.spawn = (_exe, args) => {
  require("node:fs").writeFileSync(process.env.PERSISTIVO_REOPEN_TEST_MARKER, JSON.stringify(args));
  const child = new EventEmitter(); child.unref = () => {};
  process.nextTick(() => child.emit("spawn")); return child;
};
require("node:module").syncBuiltinESMExports();
`,
        );
        const result = spawnSync(
          process.execPath,
          ["--require", hook, script, process.execPath, root],
          {
            cwd: repo,
            encoding: "utf8",
            timeout: 10000,
            maxBuffer: 262144,
            env: { ...process.env, PERSISTIVO_REOPEN_TEST_MARKER: marker },
          },
        );
        assert.equal(result.error, undefined);
        if (linked) {
          assert.notEqual(result.status, 0);
          assert.match(result.stderr, /UNSAFE_PREVIEW_DIRECTORY/);
          await assert.rejects(lstat(marker), { code: "ENOENT" });
        } else {
          assert.equal(result.status, 0, result.stderr);
          const args = JSON.parse(await readFile(marker, "utf8"));
          assert.equal(
            args[args.indexOf("--user-data-dir") + 1],
            join(root, "user"),
          );
          assert.equal(args.at(-1), join(root, "workspace"));
        }
        assert.equal(await readFile(sentinel, "utf8"), "preserved");
      } finally {
        await rm(root, { recursive: true, force: true });
        await rm(external, { recursive: true, force: true });
      }
    },
  );
}
