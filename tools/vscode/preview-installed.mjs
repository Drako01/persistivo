// Operator-invoked normal-mode acceptance window. No development extension or downloads.
import { spawn, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { codeCli } from "./code-cli.mjs";
import { writeProductSmokeFixture } from "./product-smoke-fixture.mjs";
import { inspectVsix } from "../release/inspect-vsix.mjs";
import {
  readExactLocal,
  verifyInstalledPackage,
} from "../release/installed-integrity.mjs";

const [binary, artifact, expected, ...extra] = process.argv.slice(2);
if (
  !binary ||
  !artifact ||
  !/^[a-f0-9]{64}$/.test(expected ?? "") ||
  extra.length
)
  throw Error(
    "Usage: node tools/vscode/preview-installed.mjs CODE_EXE VSIX SHA256",
  );
const exe = await realpath(resolve(binary)),
  cli = await codeCli(exe);
const bytes = await readExactLocal(artifact, 20 * 1024 * 1024),
  report = inspectVsix(bytes);
if (report.artifactSha256 !== expected) throw Error("VSIX_DIGEST_MISMATCH");
const repo = await realpath(fileURLToPath(new URL("../..", import.meta.url)));
const root = await mkdtemp(join(repo, "dist", "persistivo-ui-"));
const user = join(root, "user"),
  extensions = join(root, "extensions"),
  workspace = join(root, "workspace");
await Promise.all([
  mkdir(join(user, "User"), { recursive: true }),
  mkdir(extensions),
  mkdir(workspace),
]);
await writeProductSmokeFixture(workspace);
await writeFile(
  join(user, "User", "settings.json"),
  JSON.stringify(
    {
      "window.title": "Persistivo acceptance " + basename(root),
      "git.openRepositoryInParentFolders": "never",
      "workbench.startupEditor": "none",
      "window.restoreWindows": "none",
      "update.mode": "none",
      "extensions.autoCheckUpdates": false,
      "extensions.autoUpdate": false,
      "persistivo.language": "es-AR",
    },
    null,
    2,
  ) + "\n",
  { flag: "wx" },
);
const copy = join(root, "candidate.vsix");
await writeFile(copy, bytes, { flag: "wx", mode: 0o600 });
const common = [
  "--user-data-dir",
  user,
  "--extensions-dir",
  extensions,
  "--disable-telemetry",
  "--skip-welcome",
  "--skip-release-notes",
];
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const installed = spawnSync(
  cli.executable,
  [cli.script, ...common, "--install-extension", copy, "--force"],
  {
    shell: false,
    env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 1024 * 1024,
  },
);
if (installed.status !== 0) throw Error("PREVIEW_INSTALL_FAILED");
const verified = await verifyInstalledPackage(
  join(extensions, "armotusitio.persistivo-" + report.version),
  report,
);
await writeFile(
  join(root, "acceptance.json"),
  JSON.stringify(
    {
      ...verified,
      root,
      workspace,
      normalMode: true,
      workspaceTrust: "disabled in this isolated synthetic test profile only",
      visualAcceptance: "NOT_RUN",
    },
    null,
    2,
  ) + "\n",
  { flag: "wx" },
);
const child = spawn(
  exe,
  [...common, "--new-window", "--disable-workspace-trust", workspace],
  {
    shell: false,
    env,
    detached: true,
    stdio: "ignore",
  },
);
await new Promise((resolve, reject) => {
  child.once("spawn", resolve);
  child.once("error", reject);
});
child.unref();
console.log(
  JSON.stringify(
    {
      root,
      workspace,
      artifactSha256: report.artifactSha256,
      installedFiles: verified.verifiedFiles,
      title: "Persistivo acceptance " + basename(root),
      mode: "normal installed extension; manual acceptance pending",
    },
    null,
    2,
  ),
);
