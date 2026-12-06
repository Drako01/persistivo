// The kit MCP server for Lola, bundled by `pnpm build` (tools/build-mcp.mjs) into dist/mcp.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { policy, portfolio } from "./enterprise-fixture.mjs";
import { callMcpServer } from "../tools/vscode/mcp-stdio-client.mjs";

const dist = new URL("../dist/", import.meta.url);
const bundle = new URL("mcp.mjs", dist);
const server = (await import(bundle.href)).default;
const tool = (name) => server.tools.find((t) => t.name === name);
const context = (root) => ({
  root,
  locale: "en",
  signal: new AbortController().signal,
  progress: async () => {},
  resolvePath: async () => {
    throw Error("not used");
  },
});

async function withProject(body) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-mcp-kit-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "001_initial.sql"),
      "CREATE TABLE t(id INT); INSERT INTO t VALUES ('SECRET_CANARY');",
    );
    await writeFile(join(root, "migrations", "003_drop.sql"), "DROP TABLE t;");
    await writeFile(join(root, "portfolio.json"), JSON.stringify(portfolio));
    await writeFile(join(root, "policy.json"), JSON.stringify(policy));
    await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const overStdio = (root, requests) =>
  callMcpServer(fileURLToPath(bundle), root, requests);

test("the server lists the tools of its manifest, all read-only and local, as package.json declares", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("mcp-tools.json", dist), "utf8"),
  );
  const pkg = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(pkg.armotusitio.mcp, {
    protocol: 1,
    command: "node",
    args: ["dist/mcp.mjs", "mcp"],
    tools: "dist/mcp-tools.json",
  });
  assert.deepEqual(manifest.server, {
    name: "persistivo",
    version: pkg.version,
  });
  await withProject(async (root) => {
    const [list] = await overStdio(root, [{ method: "tools/list" }]);
    assert.deepEqual(
      list.tools.map((t) => [t.name, t.annotations]),
      manifest.tools.map((t) => [t.name, t.annotations]),
    );
  });
  assert.deepEqual(
    manifest.tools.map((t) => [
      t.name,
      t.annotations.readOnlyHint,
      t.annotations.destructiveHint,
      t.annotations.openWorldHint,
    ]),
    [
      ["persistivo_analyze_migrations", true, false, false],
      ["persistivo_enterprise_review", true, false, false],
      ["persistivo_enterprise_gate", true, false, false],
    ],
  );
});

test("analyze_migrations over stdio reports migrations, gaps and risks without SQL literals", async () => {
  await withProject(async (root) => {
    const [result] = await overStdio(root, [
      {
        method: "tools/call",
        params: {
          name: "persistivo_analyze_migrations",
          arguments: {
            engine: "sqlite",
            version: "3.49.1",
            directory: "migrations",
          },
        },
      },
    ]);
    assert.equal(result.isError, undefined);
    const data = result.structuredContent;
    assert.deepEqual(
      data.migrations.map((m) => [m.name, m.statements]),
      [
        ["001_initial.sql", 2],
        ["003_drop.sql", 1],
      ],
    );
    assert.deepEqual(data.gaps, [{ after: 1, before: 3 }]);
    assert.ok(data.bySeverity.critical + data.bySeverity.high > 0);
    assert.equal(data.risks[0].migration, "003_drop.sql");
    assert.match(result.content[0].text, /no database was contacted/);
    assert.ok(!JSON.stringify(result).includes("SECRET_CANARY"));
  });
});

test("analyze_migrations turns Persistivo refusals into kit error codes", async () => {
  await withProject(async (root) => {
    const analyze = (input) =>
      tool("persistivo_analyze_migrations").run(
        { engine: "sqlite", version: "3.49.1", ...input },
        context(root),
      );
    for (const directory of ["..", "a/b"])
      await assert.rejects(analyze({ directory }), {
        code: "EXT_PERSISTIVO_INVALID_DIRECTORY",
      });
    await assert.rejects(
      analyze({ engine: "oracle", directory: "migrations" }),
      {
        code: "EXT_PERSISTIVO_UNSUPPORTED_ENGINE",
      },
    );
    const outside = await realpath(
      await mkdtemp(join(tmpdir(), "persistivo-mcp-outside-")),
    );
    try {
      await writeFile(join(outside, "001_x.sql"), "DROP TABLE x;");
      await symlink(outside, join(root, "linked"), "junction");
      await assert.rejects(analyze({ directory: "linked" }), (error) =>
        /^EXT_PERSISTIVO_[A-Z0-9_]+$/.test(error.code),
      );
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test("enterprise_review and enterprise_gate give the same report as the command line", async () => {
  await withProject(async (root) => {
    const cli = JSON.parse(
      (
        await dispatch([
          "enterprise-review",
          root,
          "portfolio.json",
          "policy.json",
        ])
      ).stdout,
    );
    const input = { portfolio: "portfolio.json", policy: "policy.json" };
    const review = await tool("persistivo_enterprise_review").run(
      input,
      context(root),
    );
    assert.deepEqual(review.data, cli);
    assert.match(review.summary, /BLOCKED/);
    const gate = JSON.parse(
      (
        await dispatch([
          "enterprise-gate",
          root,
          "portfolio.json",
          "policy.json",
        ])
      ).stdout,
    );
    assert.deepEqual(
      (await tool("persistivo_enterprise_gate").run(input, context(root))).data,
      gate,
    );
  });
});
