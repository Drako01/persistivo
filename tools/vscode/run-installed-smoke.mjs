import { writeProductSmokeFixture } from "./product-smoke-fixture.mjs";
import { cleanupSmoke } from "./smoke-cleanup.mjs";
import { codeCli } from "./code-cli.mjs";
import { callMcpServer } from "./mcp-stdio-client.mjs";
// Operator supplies trusted existing VS Code executable and expected exact VSIX hash.
// Isolated profile only, no marketplace downloads or publication.
import { spawn } from "node:child_process";
import {
  realpath,
  lstat,
  mkdtemp,
  mkdir,
  writeFile,
  readdir,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectVsix } from "../release/inspect-vsix.mjs";
import { isUpgrade } from "../release/semver.mjs";
import {
  readExactLocal,
  verifyInstalledPackage,
} from "../release/installed-integrity.mjs";
const [binary, artifact, expected, ...rest] = process.argv.slice(2);
const [priorArtifact, priorExpected] = rest;
if (
  !binary ||
  !artifact ||
  !expected ||
  (rest.length !== 0 && rest.length !== 2) ||
  (rest.length === 2 && (!priorArtifact || !/^[a-f0-9]{64}$/.test(priorExpected))) ||
  !/^[a-f0-9]{64}$/.test(expected)
)
  throw Error(
    "Usage: node tools/vscode/run-installed-smoke.mjs TRUSTED_CODE_EXECUTABLE VSIX EXPECTED_SHA256 [PRIOR_VSIX PRIOR_SHA256]",
  );
const exe = await realpath(resolve(binary));
if (!(await lstat(exe)).isFile() || /\.(cmd|bat)$/i.test(exe))
  throw Error("VS_CODE_EXECUTABLE_REQUIRED");
const cli = await codeCli(exe);
const bytes = await readExactLocal(artifact, 20 * 1024 * 1024),
  report = inspectVsix(bytes);
if (report.artifactSha256 !== expected) throw Error("VSIX_DIGEST_MISMATCH");
const priorBytes = priorArtifact ? await readExactLocal(priorArtifact, 20 * 1024 * 1024) : null;
const prior = priorBytes ? inspectVsix(priorBytes) : null;
if (prior && (prior.artifactSha256 !== priorExpected || !isUpgrade(prior.version, report.version)))
  throw Error("VSIX_UPGRADE_BINDING");
const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-installed-"),
  ),
  user = join(root, "user"),
  extensions = join(root, "extensions"),
  workspace = join(root, "workspace"),
  copy = join(root, "candidate.vsix");
await Promise.all([mkdir(user), mkdir(extensions), mkdir(workspace)]);
await writeProductSmokeFixture(workspace);
const sentinel = join(workspace, "owner-sentinel.txt");
const sentinelBytes = Buffer.from("Persistivo synthetic workspace owner data\n");
await writeFile(sentinel, sentinelBytes, { flag: "wx", mode: 0o600 });
const originalSources = await Promise.all(
  ["persistivo-engine.json", "migrations/001_init.sql", "migrations/002_drop.sql"].map(async (name) => ({ name, bytes: await readFile(join(workspace, name)) })),
);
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
let safe = true;
function command(args, extraEnv = {}) {
  const isCli =
    args[0] === "--install-extension" ||
    args[0] === "--list-extensions" ||
    args[0] === "--uninstall-extension";
  const stage =
    args[0] === "--install-extension"
      ? "INSTALL"
      : args[0] === "--uninstall-extension"
        ? "UNINSTALL"
        : isCli ? "LIST" : "HOST";
  return new Promise((resolve, reject) => {
    const env = { ...process.env, ...extraEnv };
    delete env.ELECTRON_RUN_AS_NODE;
    if (isCli) env.ELECTRON_RUN_AS_NODE = "1";
    const child = spawn(
      isCli ? cli.executable : exe,
      [...(isCli ? [cli.script] : []), ...common, ...args],
      {
        shell: false,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let stdout = "",
      stderr = "",
      expired = false;
    const stop = () => {
      expired = true;
      safe = false;
      child.kill();
    };
    const timer = setTimeout(stop, 120000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (s) => {
      stdout += s;
      if (stdout.length > 262144) stop();
    });
    child.stderr.on("data", (s) => {
      stderr += s;
      if (stderr.length > 262144) stop();
    });
    child.once("error", () => {
      clearTimeout(timer);
      safe = false;
      reject(Error("VS_CODE_" + stage + "_START_FAILED"));
    });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      if (stage === "HOST" && code !== 0)
        console.error(
          "HOST_SMOKE_DIAGNOSTIC\n" +
            (stdout + "\n" + stderr)
              .split(/\r?\n/)
              .filter((line) => !/AgentHost|ChatModelSelection/.test(line))
              .slice(-60)
              .join("\n")
              .slice(-8192),
        );
      if (expired || signal || code !== 0)
        reject(
          Error(
            "VS_CODE_" +
              stage +
              (expired ? "_TIMEOUT_OR_OUTPUT_LIMIT" : "_FAILED"),
          ),
        );
      else resolve(stdout);
    });
  });
}
try {
  let upgrade = null;
  if (prior) {
    const priorCopy = join(root, "prior.vsix");
    await writeFile(priorCopy, priorBytes, { flag: "wx", mode: 0o600 });
    await command(["--install-extension", priorCopy, "--force"]);
    const oldListed = (await command(["--list-extensions", "--show-versions"]))
      .split(/\r?\n/).map(x => x.trim().toLowerCase());
    if (!oldListed.includes("armotusitio.persistivo@" + prior.version))
      throw Error("PRIOR_VSIX_NOT_LISTED");
    const oldDirs = (await readdir(extensions, { withFileTypes: true }))
      .filter(e => e.isDirectory() && !e.isSymbolicLink() &&
        (e.name === "armotusitio.persistivo-" + prior.version || e.name.startsWith("armotusitio.persistivo-" + prior.version + "-")));
    if (oldDirs.length !== 1) throw Error("PRIOR_VSIX_AMBIGUOUS");
    await verifyInstalledPackage(join(extensions, oldDirs[0].name), prior);
    upgrade = { fromVersion: prior.version, fromSha256: prior.artifactSha256,
      toVersion: report.version, toSha256: report.artifactSha256 };
  }
  await command(["--install-extension", copy, "--force"]);
  const listed = (await command(["--list-extensions", "--show-versions"]))
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (
    listed.filter(
      (x) =>
        x.toLowerCase() ===
        "armotusitio.persistivo@" + report.version.toLowerCase(),
    ).length !== 1
  )
    throw Error("VSIX_INSTALL_NOT_LISTED");
  if (prior && listed.some(x => x.toLowerCase() === "armotusitio.persistivo@" + prior.version))
    throw Error("PRIOR_VSIX_STILL_REGISTERED");
  const candidates = (
    await readdir(extensions, { withFileTypes: true })
  ).filter(
    (e) =>
      e.isDirectory() &&
      !e.isSymbolicLink() &&
      (e.name === "armotusitio.persistivo-" + report.version ||
        e.name.startsWith("armotusitio.persistivo-" + report.version + "-")),
  );
  if (candidates.length !== 1) throw Error("INSTALLED_EXTENSION_AMBIGUOUS");
  const installed = join(extensions, candidates[0].name),
    before = await verifyInstalledPackage(installed, report);
  const tests = fileURLToPath(new URL("./host-smoke.cjs", import.meta.url));
  const output = await command(
    [
      "--disable-extensions",
      "--disable-workspace-trust",
      "--extensionDevelopmentPath=" + installed,
      "--extensionTestsPath=" + tests,
      workspace,
    ],
    {
      PERSISTIVO_EXPECTED_EXTENSION_PATH: installed,
      PERSISTIVO_EXPECTED_EXTENSION_VERSION: report.version,
    },
  );
  if (!output.includes("PASS real Extension Host"))
    throw Error("HOST_SMOKE_RESULT_MISSING");
  const hostLine = output
    .split(/\r?\n/)
    .find((line) => line.startsWith("PERSISTIVO_HOST_QUALIFICATION "));
  if (!hostLine) throw Error("HOST_QUALIFICATION_MISSING");
  const qualification = JSON.parse(
    hostLine.slice("PERSISTIVO_HOST_QUALIFICATION ".length),
  );
  // The MCP server Lola starts must answer from the installed bytes with the tools of its manifest.
  const installedManifest = JSON.parse(
    await readFile(join(installed, "dist", "mcp-tools.json"), "utf8"),
  );
  const [mcpList, mcpAnalysis] = await callMcpServer(
    join(installed, "dist", "mcp.mjs"),
    workspace,
    [
      { method: "tools/list" },
      {
        method: "tools/call",
        params: {
          name: "persistivo_analyze_migrations",
          arguments: { engine: "sqlite", version: "3.49.1", directory: "migrations" },
        },
      },
    ],
  );
  if (
    JSON.stringify(mcpList.tools.map((t) => t.name)) !==
    JSON.stringify(installedManifest.tools.map((t) => t.name))
  )
    throw Error("MCP_TOOLS_MISMATCH");
  if (mcpAnalysis.isError || mcpAnalysis.structuredContent.migrations.length !== 2)
    throw Error("MCP_ANALYSIS_FAILED");
  const after = await verifyInstalledPackage(installed, report);
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw Error("INSTALLED_PACKAGE_CHANGED");
  // A normal uninstall must remove the registration without changing project data.
  await command(["--uninstall-extension", "armotusitio.persistivo"]);
  const remaining = (await command(["--list-extensions", "--show-versions"]))
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase());
  if (remaining.some((line) => /^armotusitio\.persistivo(?:@|$)/.test(line)))
    throw Error("VSIX_UNINSTALL_NOT_OBSERVED");
  if (!(await readFile(sentinel)).equals(sentinelBytes))
    throw Error("UNINSTALL_WORKSPACE_CHANGED");
  for (const source of originalSources)
    if (!(await readFile(join(workspace, source.name))).equals(source.bytes))
      throw Error("UNINSTALL_WORKSPACE_CHANGED");
  console.log(
    JSON.stringify(
      {
        ...after,
        lifecycle: { cleanInstall: prior ? "NOT_RUN" : "PASS", uninstall: "PASS", workspacePreserved: true,
          ...(upgrade ? { upgrade: { ...upgrade, result: "PASS" } } : {}) },
        hostSmoke: "PASS",
        mcp: { tools: mcpList.tools.length, analyzeMigrations: "PASS" },
        qualification,
        scope:
          "installed bytes: central lifecycle, six engine profiles, framework/exchange contracts, enterprise/MCP, the kit MCP server over stdio, and synthetic SQLite rehearsal/recovery; physical click, visual UX and server Docker qualification are separate",
      },
      null,
      2,
    ),
  );
} finally {
  if (!(await cleanupSmoke(root, safe, "INSTALLED_SMOKE")))
    process.exitCode ||= 1;
}
