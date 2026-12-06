import { realpath, lstat } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { rootGuard } from "./runtime-journal-store.js";
import { readBounded } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { localPath } from "./local-path.js";

/** Generates an opt-in stdio configuration only; never starts or edits the Harness. */
export async function previewHarnessMcpConfig(
  root: string,
  nodePath?: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("MCP_WORKSPACE_CHANGED");
  await guard.verify();
  const main = localPath(
    fileURLToPath(new URL("../../cli/src/main.js", import.meta.url)),
  );
  if (
    !isAbsolute(main) ||
    (await realpath(main)) !== main ||
    !(await lstat(main)).isFile()
  )
    throw Error("MCP_CLI_NOT_INSTALLED");
  const cliSha256 = hash(await readBounded(main, 1024 * 1024));
  // Electron extension hosts must not emit a Code/Electron executable as
  // a standalone Node command. The owner selects a trusted Node executable.
  if (process.versions.electron && !nodePath)
    throw Error("MCP_STANDALONE_NODE_REQUIRED");
  const requested = nodePath ?? process.execPath;
  if (!isAbsolute(requested)) throw Error("MCP_NODE_INVALID");
  const command = await realpath(requested);
  const node = await lstat(command);
  if (
    !node.isFile() ||
    !/^node(?:\.exe)?$/i.test(basename(command)) ||
    (process.platform !== "win32" && !(node.mode & 0o111))
  )
    throw Error("MCP_NODE_INVALID");
  const server = {
    type: "stdio",
    command,
    args: [main, "mcp-stdio", guard.selected, guard.identitySha256],
  };
  const config = { mcpServers: { persistivo: server } };
  const vscodeConfig = { servers: { persistivo: server } };
  const codexToml =
    "[mcp_servers.persistivo]\ncommand = " +
    JSON.stringify(command) +
    "\nargs = " +
    JSON.stringify(server.args) +
    "\n";
  const verification = [
    command,
    main,
    "enterprise-gate",
    guard.selected,
    "enterprise-portfolio.json",
    "organization-policy.json",
  ];
  await guard.verify();
  if (hash(await readBounded(main, 1024 * 1024)) !== cliSha256)
    throw Error("MCP_CLI_CHANGED");
  return {
    kind: "persistivo-harness-config-preview",
    cliSha256,
    workspaceSha256: guard.identitySha256,
    nodeVersionVerified: false,
    config,
    vscodeConfig,
    codexToml,
    verification,
    readOnlyAgentPolicy: "preserve-host-policy",
    localOnly: true,
    readOnly: true,
    activationRequired: true,
  };
}
