import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  mkdir,
  writeFile,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codeCli } from "../tools/vscode/code-cli.mjs";

test("editor CLI resolves the macOS app bundle layout without another executable", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-code-cli-mac-")),
  );
  try {
    const contents = join(root, "Contents"),
      binary = join(contents, "MacOS", "Electron"),
      script = join(contents, "Resources", "app", "out", "cli.js");
    await mkdir(join(contents, "MacOS"), { recursive: true });
    await mkdir(join(contents, "Resources", "app", "out"), { recursive: true });
    await writeFile(binary, "synthetic executable");
    await writeFile(script, "synthetic CLI");
    assert.deepEqual(await codeCli(binary), { executable: binary, script });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("editor CLI resolution supports ordinary and versioned installations and blocks ambiguity", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-code-cli-")),
  );
  const exe = join(root, "Code.exe");
  const install = async (base) => {
    const out = join(base, "resources", "app", "out");
    await mkdir(out, { recursive: true });
    await writeFile(join(base, "Code.exe"), "synthetic executable");
    await writeFile(join(out, "cli.js"), "synthetic CLI");
    return { executable: join(base, "Code.exe"), script: join(out, "cli.js") };
  };
  try {
    await writeFile(exe, "synthetic launcher");
    await assert.rejects(codeCli(exe), /MISSING_OR_AMBIGUOUS/);
    const versioned = await install(join(root, "661626d0e7"));
    assert.deepEqual(await codeCli(exe), { ...versioned, executable: exe });
    assert.deepEqual(await codeCli(versioned.executable), versioned);
    const direct = await install(root);
    await assert.rejects(codeCli(exe), /MISSING_OR_AMBIGUOUS/);
    await rm(join(root, "661626d0e7"), { recursive: true });
    assert.deepEqual(await codeCli(exe), direct);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("editor CLI refuses linked resource roots and excessive directory candidates", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-code-cli-link-")),
  );
  try {
    const exe = join(root, "Code.exe"),
      resources = join(root, "target");
    await writeFile(exe, "synthetic launcher");
    await mkdir(join(resources, "app", "out"), { recursive: true });
    await writeFile(join(resources, "app", "out", "cli.js"), "synthetic CLI");
    await symlink(
      resources,
      join(root, "resources"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await assert.rejects(codeCli(exe), /UNSAFE_CODE_CLI/);
    await Promise.all(
      Array.from({ length: 101 }, (_, i) => mkdir(join(root, "extra-" + i))),
    );
    await assert.rejects(codeCli(exe), /CODE_CLI_DIRECTORY_LIMIT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
