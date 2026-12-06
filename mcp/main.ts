// Entry point bundled by tools/build-mcp.mjs into dist/mcp.mjs; the IDE starts it as `node dist/mcp.mjs mcp`.
import { serveStdio } from "@armotusitio/mcp-kit";
import { createServer } from "./server.js";

/** The extension's version, set by the build from package.json. */
declare const __PERSISTIVO_VERSION__: string;

const server = createServer(__PERSISTIVO_VERSION__);
export default server;

if (process.argv[2] === "mcp") void serveStdio(server);
