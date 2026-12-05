import { once } from "node:events";
import { parseStrictJson } from "../../core/src/strict-json.js";
import {
  enterpriseTools,
  callEnterpriseTool,
} from "../../adapters/src/enterprise-api.js";
import { rootGuard } from "../../adapters/src/runtime-journal-store.js";

const protocols = ["2025-03-26", "2024-11-05", "2025-06-18"];
const responseLimit = 1024 * 1024;
const error = (id: unknown, code: number, message: string) => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
});
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("MCP_REQUEST");
  return value as Record<string, unknown>;
}
export function createMcpHandler(
  root: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  let initialized = false,
    ready = false,
    initializing = false;
  let guard = binding;
  return async (raw: unknown): Promise<unknown> => {
    let id: unknown = null;
    try {
      const r = object(raw);
      if (Object.hasOwn(r, "id")) {
        if (
          !(typeof r.id === "string" && r.id.length <= 128) &&
          !(typeof r.id === "number" && Number.isSafeInteger(r.id))
        )
          return error(null, -32600, "Invalid request");
        id = r.id;
      }
      if (
        r.jsonrpc !== "2.0" ||
        typeof r.method !== "string" ||
        Object.keys(r).some(
          (k) => !["jsonrpc", "id", "method", "params"].includes(k),
        )
      )
        return error(id, -32600, "Invalid request");
      if (!Object.hasOwn(r, "id")) {
        // Notifications never execute tools or produce responses. A malformed
        // initialization notification cannot transition the session to ready.
        if (
          initialized &&
          r.method === "notifications/initialized" &&
          (r.params === undefined ||
            (r.params !== null &&
              typeof r.params === "object" &&
              !Array.isArray(r.params) &&
              Object.keys(r.params).length === 0))
        )
          ready = true;
        return undefined;
      }
      const success = (result: unknown) => ({ jsonrpc: "2.0", id, result });
      if (r.method === "initialize") {
        if (initialized || initializing)
          return error(id, -32600, "Already initialized");
        const p = object(r.params);
        if (
          typeof p.protocolVersion !== "string" ||
          p.protocolVersion.length > 32 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(p.protocolVersion) ||
          Object.keys(p).some(
            (k) => !["protocolVersion", "capabilities", "clientInfo", "_meta"].includes(k),
          ) ||
          (p.capabilities !== undefined && !isRecord(p.capabilities)) ||
          (p._meta !== undefined && !isRecord(p._meta)) ||
          (p.clientInfo !== undefined &&
            (!isRecord(p.clientInfo) ||
              typeof p.clientInfo.name !== "string" ||
              !p.clientInfo.name.length ||
              p.clientInfo.name.length > 256 ||
              typeof p.clientInfo.version !== "string" ||
              !p.clientInfo.version.length ||
              p.clientInfo.version.length > 128))
        )
          return error(id, -32602, "Invalid params");
        initializing = true;
        try {
          guard ??= await rootGuard(root);
          await guard.verify();
          initialized = true;
        } finally {
          initializing = false;
        }
        return success({
          protocolVersion: protocols.includes(p.protocolVersion)
            ? p.protocolVersion
            : protocols[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "persistivo", version: "1.0.0" },
        });
      }
      if (r.method === "ping") {
        if (
          r.params !== undefined &&
          (!isRecord(r.params) ||
            Object.keys(r.params).some((k) => k !== "_meta") ||
            (r.params._meta !== undefined && !isRecord(r.params._meta)))
        )
          return error(id, -32602, "Invalid params");
        return success({});
      }
      if (!ready || !guard) return error(id, -32002, "Not initialized");
      try {
        await guard.verify();
      } catch {
        return error(id, -32003, "Workspace changed");
      }
      if (r.method === "tools/list") {
        if (
          r.params !== undefined &&
          (!isRecord(r.params) ||
            Object.keys(r.params).some((k) => k !== "_meta") ||
            (r.params._meta !== undefined && !isRecord(r.params._meta)))
        )
          return error(id, -32602, "Invalid params");
        return success({ tools: enterpriseTools });
      }
      if (r.method === "tools/call") {
        const p = object(r.params);
        if (
          Object.keys(p).some(
            (k) => !["name", "arguments", "_meta"].includes(k),
          ) ||
          typeof p.name !== "string" ||
          (p._meta !== undefined && !isRecord(p._meta))
        )
          return error(id, -32602, "Invalid params");
        try {
          const report = await callEnterpriseTool(
            guard.selected,
            p.name,
            p.arguments,
            guard,
          );
          await guard.verify();
          const text = JSON.stringify(report);
          const response = success({
            content: [{ type: "text", text }],
            isError: false,
          });
          // Bound the actual wire frame, including JSON string escaping.
          if (Buffer.byteLength(JSON.stringify(response)) + 1 > responseLimit)
            throw Error("MCP_OUTPUT_LIMIT");
          return response;
        } catch {
          return success({
            content: [{ type: "text", text: "ENTERPRISE_TOOL_BLOCKED" }],
            isError: true,
          });
        }
      }
      return error(id, -32601, "Method not found");
    } catch {
      return error(id, -32602, "Invalid params");
    }
  };
}

/** Bounded NDJSON framing: oversized requests never accumulate an unbounded line. */
export async function* mcpFrames(input: AsyncIterable<Buffer | string>) {
  let pending = Buffer.alloc(0),
    discard = false;
  const limit = 65536;
  for await (const value of input) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    let offset = 0;
    while (offset < chunk.length) {
      const newline = chunk.indexOf(10, offset),
        end = newline === -1 ? chunk.length : newline;
      const slice = chunk.subarray(offset, end);
      if (!discard) {
        if (pending.length + slice.length > limit) {
          pending = Buffer.alloc(0);
          discard = true;
        } else pending = Buffer.concat([pending, slice]);
      }
      if (newline !== -1) {
        yield discard ? null : pending;
        pending = Buffer.alloc(0);
        discard = false;
      }
      offset = newline === -1 ? chunk.length : newline + 1;
    }
  }
  if (discard || pending.length) yield null; // incomplete frames have no execution authority
}
export async function serveMcp(root: string, expectedWorkspace?: string) {
  const guard = await rootGuard(root);
  if (
    expectedWorkspace !== undefined &&
    expectedWorkspace !== guard.identitySha256
  )
    throw Error("MCP_WORKSPACE_CHANGED");
  const handle = createMcpHandler(guard.selected, guard);
  for await (const frame of mcpFrames(process.stdin)) {
    let response: unknown;
    if (frame === null)
      response = error(null, -32600, "Invalid or oversized frame");
    else
      try {
        await guard.verify();
        const text = new TextDecoder("utf-8", { fatal: true }).decode(frame);
        response = await handle(parseStrictJson(text));
        await guard.verify();
      } catch {
        response = error(null, -32700, "Invalid request");
      }
    if (
      response !== undefined &&
      !process.stdout.write(JSON.stringify(response) + "\n")
    )
      await once(process.stdout, "drain");
  }
  return 0;
}
