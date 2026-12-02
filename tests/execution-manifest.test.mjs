import assert from "node:assert/strict";
import { test } from "node:test";
import {
  realpath,
  readFile,
  mkdtemp,
  cp,
  writeFile,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { discover } from "../dist/packages/adapters/src/discovery.js";
import { bindExecutionManifest } from "../dist/packages/core/src/execution-manifest.js";
import {
  executionManifest,
  revalidateExecutionManifest,
} from "../dist/packages/adapters/src/execution-manifest.js";
const root = await realpath("fixtures"),
  hash = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const input = async () => {
  const r = await discover(root, "migrations", "16.4");
  return {
    planSha256: "a".repeat(64),
    configSha256: "b".repeat(64),
    projectSha256: "c".repeat(64),
    sources: r.migrations,
    blockers: ["UNQUALIFIED"],
  };
};
test("exact statement binding uses UTF-16 locations and SHA-256 of UTF-8 slices", async () => {
  const r = await discover(root, "migrations", "16.4");
  for (const file of r.migrations) {
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(await readFile(join(root, file.relativePath)));
    for (const b of file.statementBindings) {
      assert.equal(b.sha256, hash(text.slice(b.start, b.end)));
      assert.equal(b.ordinal, file.statementBindings.indexOf(b) + 1);
    }
  }
});
test("manifest is deterministic, redacted, nonexecutable and bound to exact plan", async () => {
  const a = await executionManifest(
      root,
      "persistivo.json",
      "rehearsal-draft.json",
    ),
    b = await executionManifest(
      root,
      "persistivo.json",
      "rehearsal-draft.json",
    );
  assert.deepEqual(a, b);
  assert.equal(a.manifest.executable, false);
  assert.equal(a.manifest.verdict, "BLOCKED");
  assert.ok(a.manifest.totalStatements > 0);
  assert.doesNotMatch(JSON.stringify(a), /CREATE TABLE|migrations\/|\.sql"/);
  const r = await revalidateExecutionManifest(
    root,
    "persistivo.json",
    "rehearsal-draft.json",
    a.manifestSha256,
  );
  assert.equal(r.matched, true);
  assert.equal(r.executable, false);
});
test("file changes, even comments, invalidate reviewed manifest hash", async () => {
  const dir = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-manifest-")),
  );
  try {
    await cp(root, dir, { recursive: true });
    const a = await executionManifest(
      dir,
      "persistivo.json",
      "rehearsal-draft.json",
    );
    const path = join(dir, "migrations", "001_initial.sql"),
      raw = await readFile(path, "utf8");
    await writeFile(path, raw + "\n-- changed\n");
    const r = await revalidateExecutionManifest(
      dir,
      "persistivo.json",
      "rehearsal-draft.json",
      a.manifestSha256,
    );
    assert.equal(r.matched, false);
    assert.equal(r.verdict, "BLOCKED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
for (const change of [
  (x) => (x.sources[0].statementBindings = []),
  (x) => (x.sources[0].statementBindings[0].sha256 = "bad"),
  (x) => x.sources[0].statementBindings[0].start++,
  (x) => (x.sources[0].statementBindings[0].ordinal = 2),
  (x) => (x.sources[0].statementBindings[0].kind = "unsupported"),
  (x) => (x.sources[0].bytes = 99999999),
  (x) => (x.sources[0].grammar.status = "executed"),
  (x) => (x.planSha256 = "bad"),
]) {
  test(
    "manifest rejects inconsistent binding " + change.toString(),
    async () => {
      const v = await input();
      change(v);
      assert.throws(() => bindExecutionManifest(v));
    },
  );
}
