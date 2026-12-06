import { spawn } from "node:child_process";

/**
 * Starts an MCP server bundle as the ArmotuSitio IDE does (`node BUNDLE mcp`, project in
 * ARMOTUSITIO_PROJECT_ROOT), initializes it, sends each request and returns their results in order.
 */
export async function callMcpServer(bundle, root, requests, timeoutMs = 60000) {
  const child = spawn(process.execPath, [bundle, "mcp"], {
    env: { ...process.env, ARMOTUSITIO_PROJECT_ROOT: root },
    shell: false,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const responses = new Map();
  let buffer = "";
  const send = (message) =>
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  let timer;
  await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(Error("MCP_SERVER_TIMEOUT")), timeoutMs);
    child.once("error", reject);
    child.once("exit", () => reject(Error("MCP_SERVER_EXITED")));
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      buffer += chunk;
      for (let end; (end = buffer.indexOf("\n")) >= 0; ) {
        const message = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        responses.set(message.id, message);
        if (message.id === 0) {
          send({ method: "notifications/initialized" });
          requests.forEach((request, i) => send({ id: i + 1, ...request }));
        }
        if (responses.size === requests.length + 1) resolve();
      }
    });
    send({
      id: 0,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "persistivo-check", version: "1" },
      },
    });
  }).finally(() => {
    clearTimeout(timer);
    child.kill();
  });
  return requests.map((_, i) => responses.get(i + 1).result);
}
