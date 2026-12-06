import test from "node:test";
import assert from "node:assert/strict";
import { createMcpHandler } from "../dist/packages/cli/src/mcp.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
test("MCP is explicit, read-only, initialized and rejects path escape", async () => {
  const h = createMcpHandler(".");
  const request = (method, params = {}, id = 1) =>
    h({ jsonrpc: "2.0", id, method, params });
  assert.equal((await request("tools/list")).error.code, -32002);
  assert.equal(
    (await request("initialize", { protocolVersion: "2025-03-26" })).result
      .serverInfo.name,
    "persistivo",
  );
  assert.equal(
    await h({ jsonrpc: "2.0", method: "notifications/initialized" }),
    undefined,
  );
  assert.deepEqual(
    (await request("tools/list")).result.tools.map((t) => t.name),
    ["persistivo_enterprise_review", "persistivo_enterprise_gate"],
  );
  assert.equal(
    (
      await request("tools/call", {
        name: "persistivo_enterprise_review",
        arguments: { portfolio: "../secret.json", policy: "policy.json" },
      })
    ).result.isError,
    true,
  );
  assert.equal(
    (await request("tools/call", { name: "execute", arguments: {} })).result
      .isError,
    true,
  );
  assert.equal((await request("resources/read")).error.code, -32601);
});
test("enterprise review appears in all locales without displaying arbitrary strings", () => {
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const p = projectProductResult(locale, "enterpriseReview", {
      kind: "persistivo-enterprise-review",
      verdict: "BLOCKED",
      projects: 1,
      health: [
        {
          projectSha256: "a".repeat(64),
          engine: "mongodb",
          environment: "production",
          critical: 1,
          drift: 0,
          verdict: "BLOCKED",
          secret: "CANARY",
        },
      ],
    });
    assert.equal(p.tables[0].rows.length, 1);
    assert.doesNotMatch(JSON.stringify(p), /CANARY/);
  }
});

test("bounded MCP framing rejects oversized and incomplete requests without retaining their content", async () => {
  const { mcpFrames } = await import("../dist/packages/cli/src/mcp.js");
  async function* chunks() {
    yield Buffer.from("abc");
    yield Buffer.from("def\n");
    yield Buffer.alloc(70000, 65);
    yield Buffer.from("\nvalid\nincomplete");
  }
  const frames = [];
  for await (const value of mcpFrames(chunks()))
    frames.push(value === null ? null : value.toString());
  assert.deepEqual(frames, ["abcdef", null, "valid", null]);
});

test("stdio integration executes the compiled read-only server with a real local portfolio", async () => {
  const { spawn } = await import("node:child_process");
  const { mkdtemp, realpath, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createHash } = await import("node:crypto");
  const { previewHarnessMcpConfig } = await import(
    "../dist/packages/adapters/src/mcp-harness-config.js"
  );
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-mcp-")));
  try {
    const d = (c) => c.repeat(64);
    const policy = {
      schemaVersion: 1,
      kind: "persistivo-organization-policy",
      maxCritical: 0,
      maxHigh: 0,
      maxDrift: 0,
      requireComplete: true,
    };
    await writeFile(
      join(root, "policy.json"),
      JSON.stringify({
        ...policy,
        policySha256: createHash("sha256")
          .update(JSON.stringify(policy))
          .digest("hex"),
      }),
    );
    await writeFile(
      join(root, "portfolio.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "persistivo-enterprise-portfolio",
        snapshots: [
          {
            schemaVersion: 1,
            kind: "persistivo-enterprise-snapshot",
            projectSha256: d("a"),
            scopeSha256: d("b"),
            engine: "sqlite",
            version: "3.49.1",
            environment: "development",
            capturedAt: "2026-12-04T00:00:00.000Z",
            coverage: "partial",
            objects: [],
            findings: [],
          },
        ],
      }),
    );
    const { config } = await previewHarnessMcpConfig(root);
    const server = config.mcpServers.persistivo;
    assert.equal(server.type, "stdio");
    const child = spawn(server.command, server.args, {
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
      windowsHide: true,
    });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (c) => {
      stdout += c;
    });
    child.stderr.on("data", (c) => {
      stderr += c;
    });
    const frames = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "persistivo-test", version: "1" },
        },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "persistivo_enterprise_review",
          arguments: { portfolio: "portfolio.json", policy: "policy.json" },
        },
      },
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "persistivo_enterprise_gate",
          arguments: { portfolio: "portfolio.json", policy: "policy.json" },
        },
      },
    ];
    const exited = new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    const timer = setTimeout(() => child.kill(), 15000);
    try {
      child.stdin.end(frames.map((v) => JSON.stringify(v)).join("\n") + "\n");
      assert.equal(await exited, 0);
      assert.equal(stderr, "");
      const responses = stdout
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s));
      assert.equal(responses.length, 4);
      assert.equal(responses[2].result.isError, false);
      const review = JSON.parse(responses[2].result.content[0].text);
      assert.equal(review.verdict, "BLOCKED");
      assert.equal(review.release, "INCONCLUSIVE");
      const gate = JSON.parse(responses[3].result.content[0].text);
      assert.equal(gate.verdict, "BLOCKED");
      assert.equal(gate.publicationAuthorized, false);
      assert.equal(gate.violations, 1);
    } finally {
      clearTimeout(timer);
      child.kill();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("an initialized MCP session cannot rebind to a replacement workspace", async () => {
  const { mkdtemp, realpath, mkdir, rename, writeFile, rm } = await import(
    "node:fs/promises"
  );
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { prepareOrganizationPolicy } = await import(
    "../dist/packages/adapters/src/enterprise-policy.js"
  );
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-mcp-root-")),
  );
  const root = join(parent, "workspace");
  try {
    await mkdir(root);
    const handler = createMcpHandler(root);
    const request = (method, params = {}, id = 1) =>
      handler({ jsonrpc: "2.0", id, method, params });
    assert.equal(
      (await request("initialize", { protocolVersion: "2025-03-26" })).result
        .serverInfo.name,
      "persistivo",
    );
    await handler({ jsonrpc: "2.0", method: "notifications/initialized" });
    await rename(root, join(parent, "original"));
    await mkdir(root);
    const policy = prepareOrganizationPolicy({
      schemaVersion: 1,
      kind: "persistivo-organization-policy-draft",
      maxCritical: 0,
      maxHigh: 0,
      maxDrift: 0,
      requireComplete: true,
    });
    const portfolio = {
      schemaVersion: 1,
      kind: "persistivo-enterprise-portfolio",
      snapshots: [
        {
          schemaVersion: 1,
          kind: "persistivo-enterprise-snapshot",
          projectSha256: "a".repeat(64),
          scopeSha256: "b".repeat(64),
          engine: "sqlite",
          version: "3.49.1",
          environment: "development",
          capturedAt: "2026-12-04T00:00:00.000Z",
          coverage: "partial",
          objects: [],
          findings: [],
        },
      ],
    };
    await writeFile(join(root, "portfolio.json"), JSON.stringify(portfolio));
    await writeFile(join(root, "policy.json"), JSON.stringify(policy));
    const params = {
      name: "persistivo_enterprise_review",
      arguments: { portfolio: "portfolio.json", policy: "policy.json" },
    };
    const denied = await request("tools/call", params);
    assert.equal(denied.error.code, -32003);
    assert.equal(denied.result, undefined);
    const fresh = createMcpHandler(root);
    await fresh({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26" },
    });
    await fresh({ jsonrpc: "2.0", method: "notifications/initialized" });
    const allowed = await fresh({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params,
    });
    assert.equal(allowed.result.isError, false);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("MCP rejects malformed lifecycle transitions and ambiguous tool envelopes", async () => {
  const handler = createMcpHandler(".");
  const request = (method, params, id = 1) =>
    handler({
      jsonrpc: "2.0",
      method,
      id,
      ...(params === undefined ? {} : { params }),
    });
  assert.equal(
    (await request("initialize", { protocolVersion: "x" })).error.code,
    -32602,
  );
  const attempts = await Promise.all([
    request("initialize", { protocolVersion: "2025-03-26" }, 2),
    request("initialize", { protocolVersion: "2025-03-26" }, 3),
  ]);
  assert.equal(attempts.filter((r) => r.result).length, 1);
  assert.equal(attempts.filter((r) => r.error?.code === -32600).length, 1);
  assert.equal(
    await handler({
      jsonrpc: "2.0",
      method: "notifications/initialized",
      params: { invalid: true },
    }),
    undefined,
  );
  assert.equal((await request("tools/list")).error.code, -32002);
  assert.equal(
    await handler({ jsonrpc: "2.0", method: "notifications/initialized" }),
    undefined,
  );
  assert.equal(
    (await request("tools/list", { cursor: "unknown" })).error.code,
    -32602,
  );
  assert.equal(
    (
      await request("tools/call", {
        name: "persistivo_enterprise_gate",
        arguments: {},
        execute: true,
      })
    ).error.code,
    -32602,
  );
  assert.equal((await request("tools/list")).result.tools.length, 2);
});

test("generated MCP configuration requires its original workspace at process startup", async () => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtemp, realpath, mkdir, rename, rm } = await import(
    "node:fs/promises"
  );
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { previewHarnessMcpConfig } = await import(
    "../dist/packages/adapters/src/mcp-harness-config.js"
  );
  const parent = await realpath(await mkdtemp(join(tmpdir(), "mcp-start-")));
  const root = join(parent, "workspace");
  try {
    await mkdir(root);
    await assert.rejects(previewHarnessMcpConfig(root, "node"));
    const preview = await previewHarnessMcpConfig(root, process.execPath);
    const server = preview.config.mcpServers.persistivo;
    assert.equal(server.args.at(-1), preview.workspaceSha256);
    assert.equal(preview.nodeVersionVerified, false);
    await rename(root, join(parent, "original"));
    await mkdir(root);
    const result = spawnSync(server.command, server.args, {
      encoding: "utf8",
      input: "",
      timeout: 15000,
      shell: false,
      windowsHide: true,
    });
    assert.equal(result.status, 4);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, "MCP_BLOCKED\n");
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("MCP validates optional handshake metadata and rejects malformed ping and tool metadata", async () => {
  const handler = createMcpHandler(".");
  const request = (method, params) =>
    handler({ jsonrpc: "2.0", id: 1, method, params });
  const version = { protocolVersion: "2025-03-26" };
  for (const extra of [
    { capabilities: [] },
    { clientInfo: { name: "client" } },
    { clientInfo: { name: "", version: "1" } },
    { _meta: null },
    { execute: true },
  ])
    assert.equal(
      (await request("initialize", { ...version, ...extra })).error.code,
      -32602,
    );
  assert.equal((await request("ping", { arbitrary: true })).error.code, -32602);
  assert.ok((await request("ping", { _meta: {} })).result);
  assert.ok(
    (
      await request("initialize", {
        ...version,
        capabilities: {},
        clientInfo: { name: "client", version: "1" },
      })
    ).result,
  );
  await handler({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal((await request("tools/list", { _meta: [] })).error.code, -32602);
  assert.equal(
    (
      await request("tools/call", {
        name: "persistivo_enterprise_gate",
        arguments: {},
        _meta: "invalid",
      })
    ).error.code,
    -32602,
  );
  assert.equal(
    (await request("tools/list", { _meta: {} })).result.tools.length,
    2,
  );
});

test("Harness configuration preview cannot rebind after the host Node selection prompt", async () => {
  const { mkdtemp, realpath, mkdir, rename, rm } = await import(
    "node:fs/promises"
  );
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { rootGuard } = await import(
    "../dist/packages/adapters/src/runtime-journal-store.js"
  );
  const { previewHarnessMcpConfig } = await import(
    "../dist/packages/adapters/src/mcp-harness-config.js"
  );
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-harness-dialog-")),
  );
  const root = join(parent, "workspace");
  try {
    await mkdir(root);
    const binding = await rootGuard(root);
    await rename(root, join(parent, "original"));
    await mkdir(root);
    await assert.rejects(
      previewHarnessMcpConfig(root, process.execPath, binding),
    );
    const fresh = await previewHarnessMcpConfig(root, process.execPath);
    assert.notEqual(fresh.workspaceSha256, binding.identitySha256);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("MCP framing handles byte-sized chunks and retains independent frames at exact limit", async () => {
  const { mcpFrames } = await import("../dist/packages/cli/src/mcp.js");
  async function* chunks() {
    for (let i = 0; i < 65536; i++) yield Buffer.from("a");
    yield Buffer.from("\nb\n");
    yield Buffer.alloc(65537, 99);
    yield Buffer.from("\nlast\n");
  }
  const frames = [];
  for await (const frame of mcpFrames(chunks())) frames.push(frame);
  assert.equal(frames[0].length, 65536);
  assert.equal(frames[0].toString(), "a".repeat(65536));
  assert.equal(frames[1].toString(), "b");
  assert.equal(frames[2], null);
  assert.equal(frames[3].toString(), "last");
});

test("MCP tool descriptors declare local read-only behavior and enforce file patterns", async () => {
  const handler = createMcpHandler(".");
  await handler({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-03-26" },
  });
  await handler({ jsonrpc: "2.0", method: "notifications/initialized" });
  const response = await handler({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
  });
  for (const tool of response.result.tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.equal(tool.annotations.destructiveHint, false);
    const pattern = new RegExp(tool.inputSchema.properties.portfolio.pattern);
    assert.ok(pattern.test("portfolio.json"));
    assert.ok(!pattern.test("../portfolio.json"));
    assert.ok(!pattern.test("portfolioXjson"));
  }
});
