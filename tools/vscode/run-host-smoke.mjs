import { writeProductSmokeFixture } from "./product-smoke-fixture.mjs";
import { cleanupSmoke } from "./smoke-cleanup.mjs";
// Explicit local operator run with an existing VS Code executable; no downloads or extensions installed.
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, realpath, lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const [binary, ...rest] = process.argv.slice(2);
if (!binary || rest.length) {
  console.error(
    "Usage: node tools/vscode/run-host-smoke.mjs ABSOLUTE_CODE_EXECUTABLE",
  );
  process.exitCode = 2;
} else {
  const exe = await realpath(resolve(binary)),
    stat = await lstat(exe);
  if (!stat.isFile() || /\.(cmd|bat)$/i.test(exe))
    throw Error("VS_CODE_EXECUTABLE_REQUIRED");
  const repo = await realpath(fileURLToPath(new URL("../..", import.meta.url))),
    root = await mkdtemp(join(tmpdir(), "persistivo-vscode-"));
  const user = join(root, "user"),
    extensions = join(root, "extensions"),
    workspace = join(root, "workspace");
  await mkdir(user);
  await mkdir(extensions);
  await mkdir(workspace);
  await writeProductSmokeFixture(workspace);
  // An IDE can inherit Electron's Node mode; the GUI runner must clear it.
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  let exited = false;
  try {
    const code = await new Promise((resolve, reject) => {
      const child = spawn(
        exe,
        [
          "--user-data-dir",
          user,
          "--extensions-dir",
          extensions,
          "--disable-extensions",
          "--skip-welcome",
          "--skip-release-notes",
          "--disable-telemetry",
          "--disable-workspace-trust",
          "--extensionDevelopmentPath=" + repo,
          "--extensionTestsPath=" +
            join(repo, "tools", "vscode", "host-smoke.cjs"),
          workspace,
        ],
        { stdio: "inherit", shell: false, env },
      );
      const timer = setTimeout(() => {
        child.kill();
        reject(Error("HOST_SMOKE_TIMEOUT"));
      }, 120000);
      child.once("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.once("close", (code) => {
        exited = true;
        clearTimeout(timer);
        resolve(code);
      });
    });
    process.exitCode = code === 0 ? 0 : 1;
  } finally {
    if (!(await cleanupSmoke(root, exited, "HOST_SMOKE")))
      process.exitCode ||= 1;
  }
}
