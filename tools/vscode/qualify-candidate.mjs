// Build once and qualify those installed bytes. No registry mutation.
import { spawn, execFileSync } from "node:child_process";
import { mkdir, writeFile, copyFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { downloadAndUnzipVSCode } from "@vscode/test-electron";
import { inspectFile } from "../release/inspect-vsix.mjs";
import { verifyRelease } from "../release/verify-release.mjs";

const root = await realpath(fileURLToPath(new URL("../..", import.meta.url)));
const sourceSha = process.env.PERSISTIVO_SOURCE_SHA;
function verifySource() {
if (
  !/^[a-f0-9]{40}$/.test(sourceSha ?? "") ||
  execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim() !== sourceSha ||
  execFileSync("git", ["status", "--porcelain"], {
    cwd: root,
    encoding: "utf8",
  }).trim()
)
  throw Error("CLEAN_EXACT_SOURCE_SHA_REQUIRED");
}
verifySource();
const run = (script, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, script), ...args], {
      cwd: root,
      shell: false,
      stdio: ["ignore", "pipe", "inherit"],
    });
    let output = "", overflow = false, bytesSeen = 0;
    child.stdout.setEncoding("utf8");
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("QUALIFICATION_TIMEOUT"));
    }, 180000);
    child.stdout.on("data", (bytes) => {
      bytesSeen += Buffer.byteLength(bytes);
      if (bytesSeen > 2 * 1024 * 1024) { overflow = true; child.kill(); return; }
      if (!overflow) output += bytes;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      code === 0 && !overflow
        ? resolve(output)
        : reject(Error(`QUALIFICATION_FAILED: ${script}`));
    });
  });
const output = await run("tools/release/package-candidate.mjs", [
  "node_modules/@vscode/vsce/vsce",
  "4.1.1",
]);
const directory = output
  .split(/\r?\n/)
  .find((line) => line.startsWith(join(root, "dist", "persistivo-release-")));
if (!directory) throw Error("CANDIDATE_DIRECTORY_MISSING");
const artifact = join(directory, "persistivo.vsix"),
  inspection = await inspectFile(artifact);
const prior = process.env.PERSISTIVO_PRIOR_VSIX;
const priorSha = process.env.PERSISTIVO_PRIOR_SHA256;
if (!!prior !== !!priorSha || (priorSha && !/^[a-f0-9]{64}$/.test(priorSha)))
  throw Error("PRIOR_VSIX_AND_SHA_REQUIRED");
const installations = [];
const upgrades = [];
for (const version of ["1.147.0", "1.149.0"]) {
  const executable =
    version === "1.149.0" && process.env.PERSISTIVO_CODE_EXECUTABLE
      ? process.env.PERSISTIVO_CODE_EXECUTABLE
      : await downloadAndUnzipVSCode(version);
  const tested = JSON.parse(
    await run("tools/vscode/run-installed-smoke.mjs", [
      executable,
      artifact,
      inspection.artifactSha256,
    ]),
  );
  if (tested.qualification.editor !== version)
    throw Error("TESTED_EDITOR_VERSION_MISMATCH");
  installations.push(tested);
  if (prior) {
    const upgrade = JSON.parse(await run("tools/vscode/run-installed-smoke.mjs", [
      executable, artifact, inspection.artifactSha256, prior, priorSha,
    ]));
    if (upgrade.qualification.editor !== version ||
        upgrade.lifecycle.upgrade?.result !== "PASS" ||
        upgrade.lifecycle.upgrade.fromSha256 !== priorSha ||
        upgrade.lifecycle.upgrade.toSha256 !== inspection.artifactSha256)
      throw Error("UPGRADE_QUALIFICATION_MISMATCH");
    upgrades.push(upgrade);
  }
}
verifySource();
const installed = installations[0];
const destination = join(root, "dist", "release");
await mkdir(destination, { recursive: true });
const file = `persistivo-${inspection.version}.vsix`;
await copyFile(artifact, join(destination, file));
for (const file of ["inspection.json", "build-inventory.json", "sbom.cdx.json"])
  await copyFile(join(directory, file), join(destination, file));
await writeFile(
  join(destination, "SHA256SUMS"),
  `${inspection.artifactSha256}  ${file}\n`,
);
await writeFile(
  join(destination, "qualification.json"),
  JSON.stringify(
    {
      schemaVersion: 1,
      sourceSha,
      version: inspection.version,
      artifactSha256: inspection.artifactSha256,
      editors: installations.map((result) => result.qualification.editor),
      installations,
      upgrades,
      upgradeStatus: prior ? "PASS" : "NOT_RUN",
      installed,
      platform: process.platform,
    },
    null,
    2,
  ) + "\n",
);
const qualified = await verifyRelease(destination, inspection.version, sourceSha);
verifySource();
console.log(JSON.stringify(qualified));
