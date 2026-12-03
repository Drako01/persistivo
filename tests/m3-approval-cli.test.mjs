import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("noninteractive runtime without explicit approval transport stays blocked", async () => {
  const root = await mkdtemp(join(tmpdir(), "persistivo-m3-cli-"));
  try {
    await writeFile(join(root, "plan.json"), "{}");
    const child = spawn(process.execPath, [
      "dist/packages/cli/src/main.js",
      "relational-rehearse",
      root,
      "plan.json",
    ]);
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.stdin.end();
    const code = await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    assert.equal(code, 4);
    assert.match(stderr, /INTERACTIVE_APPROVAL_REQUIRED/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("explicit stdin approval answers each exact SQLite phase, no approve-all", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-m3-pipe-"),
  );
  try {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(":memory:");
    const version = db
      .prepare("SELECT sqlite_version() AS version")
      .get().version;
    db.close();
    await writeFile(
      join(root, "plan.json"),
      JSON.stringify({
        schemaVersion: 1,
        engine: "sqlite",
        version,
        fixture: {
          schemaVersion: 1,
          seed: 2,
          rows: 8,
          clock: "2026-01-01T00:00:00.000Z",
          profile: "commerce",
        },
        setup: [],
        up: [
          {
            kind: "create-index",
            table: "m3_orders",
            index: "reference_idx",
            columns: ["reference"],
            unique: true,
          },
        ],
        down: [],
        forward: [],
        beforeChecks: [],
        afterChecks: [],
      }),
    );
    const child = spawn(process.execPath, [
      "dist/packages/cli/src/main.js",
      "relational-rehearse",
      root,
      "plan.json",
      "--approval-stdin",
    ]);
    let buffer = "",
      stdout = "",
      stderr = "";
    const approvals = [];
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines)
        if (line.startsWith("PERSISTIVO_APPROVAL ")) {
          const r = JSON.parse(line.slice("PERSISTIVO_APPROVAL ".length));
          approvals.push(r);
          child.stdin.write(r.digest + "\n");
        }
    });
    const code = await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    assert.equal(code, 0, stderr);
    assert.equal(approvals.length, 2);
    assert.notEqual(approvals[0].digest, approvals[1].digest);
    assert.equal(JSON.parse(stdout).cleanup, "CLEANED");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
