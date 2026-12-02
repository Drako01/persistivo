import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseProjectConfig } from "../dist/packages/core/src/project-config.js";
import { parseLedger } from "../dist/packages/core/src/ledger-input.js";
import { readLocalJson } from "../dist/packages/adapters/src/local-file.js";
const cfg = {
  schemaVersion: 1,
  engine: "postgresql",
  version: "16",
  directory: "migrations",
  mode: "offline",
};
test("config is strict offline and explicit", () => {
  assert.deepEqual(parseProjectConfig(cfg), cfg);
  for (const change of [
    { mode: "production" },
    { directory: "../elsewhere" },
    { engine: "mysql" },
    { password: "canary" },
    { version: "latest" },
    { directory: "a/b" },
  ])
    assert.throws(() => parseProjectConfig({ ...cfg, ...change }));
});
test("ledger validates exact shape and hashes", () => {
  const entry = { name: "1_a.sql", sha256: "a".repeat(64) };
  assert.deepEqual(parseLedger({ schemaVersion: 1, entries: [entry] }), [
    entry,
  ]);
  for (const bad of [
    { ...entry, secret: "canary" },
    { ...entry, name: "../x.sql" },
    { ...entry, sha256: "bad" },
  ])
    assert.throws(() => parseLedger({ schemaVersion: 1, entries: [bad] }));
});
test("local JSON reader rejects traversal, size and malformed UTF8", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-json-")),
  );
  try {
    await writeFile(join(root, "config.json"), JSON.stringify(cfg));
    assert.deepEqual((await readLocalJson(root, "config.json")).value, cfg);
    await assert.rejects(
      readLocalJson(root, "../config.json"),
      /INVALID_JSON_NAME/,
    );
    await assert.rejects(readLocalJson(root, "config.json", 3), /BYTE_LIMIT/);
    await writeFile(join(root, "bad.json"), Buffer.from([255, 254]));
    await assert.rejects(readLocalJson(root, "bad.json"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("local JSON reader rejects symlink", async (t) => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-link-")),
  );
  try {
    await writeFile(join(root, "config.json"), JSON.stringify(cfg));
    try {
      await symlink(
        join(root, "config.json"),
        join(root, "alias.json"),
        "file",
      );
    } catch (e) {
      if (e.code === "EPERM" || e.code === "EACCES") {
        t.skip("symlink privilege unavailable");
        return;
      }
      throw e;
    }
    await assert.rejects(readLocalJson(root, "alias.json"), /UNSAFE_FILE/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
