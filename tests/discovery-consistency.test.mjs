import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  mkdir,
  writeFile,
  rm,
  symlink,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { discover } from "../dist/packages/adapters/src/discovery.js";
async function root(fn) {
  const d = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-discovery-")),
  );
  try {
    await mkdir(join(d, "migrations"));
    await fn(d);
  } finally {
    await rm(d, { recursive: true, force: true });
  }
}
test("discovery returns stable exact file bindings including empty and Unicode files", async () =>
  root(async (d) => {
    await writeFile(join(d, "migrations", "1_empty.sql"), "");
    await writeFile(
      join(d, "migrations", "2_comment.sql"),
      "-- π\nCREATE TABLE a (id integer);",
    );
    const a = await discover(d, "migrations", "16.16"),
      b = await discover(d, "migrations", "16.16");
    assert.deepEqual(a, b);
    assert.equal(a.migrations.length, 2);
    assert.equal(a.migrations[0].bytes, 0);
    assert.equal(a.migrations[1].grammar.statements.length, 1);
  }));
test("linked migration source rejected even when target stays within workspace", async () =>
  root(async (d) => {
    const target = join(d, "other.sql");
    await writeFile(target, "SELECT 1;");
    try {
      await symlink(target, join(d, "migrations", "1_link.sql"), "file");
    } catch (e) {
      if (process.platform === "win32" && ["EPERM", "EACCES"].includes(e.code))
        return;
      throw e;
    }
    await assert.rejects(discover(d, "migrations", "16.16"));
  }));
