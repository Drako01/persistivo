// Reopen an existing project-owned acceptance profile; never install or change settings.
import { spawn } from "node:child_process";
import { lstat, realpath } from "node:fs/promises";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectVsix } from "../release/inspect-vsix.mjs";
import {
  readExactLocal,
  verifyInstalledPackage,
} from "../release/installed-integrity.mjs";
const [binary, profile, ...extra] = process.argv.slice(2);
if (!binary || !profile || extra.length)
  throw Error("Usage: node tools/vscode/reopen-installed.mjs CODE_EXE PROFILE");
const repo = await realpath(fileURLToPath(new URL("../..", import.meta.url)));
const root = resolve(profile),
  exe = await realpath(resolve(binary));
if (
  dirname(root) !== join(repo, "dist") ||
  !/^persistivo-ui-[A-Za-z0-9]{6}$/.test(basename(root)) ||
  (await realpath(root)) !== root ||
  !(await lstat(exe)).isFile() ||
  /\.(cmd|bat)$/i.test(exe)
)
  throw Error("UNSAFE_PREVIEW_PROFILE");
const user = join(root, "user"),
  workspace = join(root, "workspace");
const verifyDirectories = async () => {
  for (const path of [root, user, workspace]) {
    const stat = await lstat(path);
    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      (await realpath(path)) !== path
    )
      throw Error("UNSAFE_PREVIEW_DIRECTORY");
  }
};
await verifyDirectories();
const report = inspectVsix(
  await readExactLocal(join(root, "candidate.vsix"), 20 * 1024 * 1024),
);
await verifyInstalledPackage(
  join(root, "extensions", "armotusitio.persistivo-" + report.version),
  report,
);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
await verifyDirectories();
const child = spawn(
  exe,
  [
    "--user-data-dir",
    user,
    "--extensions-dir",
    join(root, "extensions"),
    "--new-window",
    "--skip-welcome",
    "--skip-release-notes",
    "--disable-telemetry",
    "--disable-workspace-trust",
    workspace,
  ],
  { shell: false, detached: true, stdio: "ignore", env },
);
await new Promise((resolve, reject) => {
  child.once("spawn", resolve);
  child.once("error", reject);
});
child.unref();
console.log(
  JSON.stringify({
    profile: root,
    artifactSha256: report.artifactSha256,
    launched: true,
    inspected: false,
  }),
);
