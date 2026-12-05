import { realpath, lstat } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { rootGuard } from "./runtime-journal-store.js";
import { readBounded } from "./local-file.js";
import { hash } from "./runtime-preflight.js";

/** Generates an opt-in stdio configuration only; never starts or edits the Harness. */
export async function previewHarnessMcpConfig(root: string) {
  const guard = await rootGuard(root);
  const main = resolve(
    fileURLToPath(new URL("../../cli/src/main.js", import.meta.url)),
  );
  if (
    !isAbsolute(main) ||
    (await realpath(main)) !== main ||
    !(await lstat(main)).isFile()
  )
    throw Error("MCP_CLI_NOT_INSTALLED");
  const cliSha256 = hash(await readBounded(main, 1024 * 1024));
  const command = await realpath(process.execPath);
  if (!isAbsolute(command) || !(await lstat(command)).isFile())
    throw Error("MCP_NODE_INVALID");
  const server = {
    type: "stdio",
    command,
    args: [main, "mcp-stdio", guard.selected],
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
