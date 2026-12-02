import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
const root = await realpath("fixtures");
test("validate checks configuration only", async () => {
  const r = await dispatch(["validate", root, "persistivo.json"]);
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(r.stdout).release, "INCONCLUSIVE");
});
test("analyze and gate fail closed even with recognized SQL", async () => {
  const a = await dispatch(["analyze", root, "persistivo.json"]),
    g = await dispatch(["gate", root, "persistivo.json"]);
  assert.equal(a.code, 3);
  assert.equal(g.code, 3);
  assert.equal(JSON.parse(a.stdout).verdict, "INCONCLUSIVE");
  assert.equal(JSON.parse(g.stdout).reason, "RUNTIME_EVIDENCE_REQUIRED");
});
test("report formats never expose source filenames", async () => {
  for (const format of ["json", "markdown", "junit"]) {
    const r = await dispatch(["report", root, "persistivo.json", format]);
    assert.equal(r.code, 3);
    assert.ok(!r.stdout.includes(".sql"));
    assert.match(r.stdout, /INCONCLUSIVE/);
  }
});
test("catalog comparison and dependency summaries redact identifiers", async () => {
  const folder = await realpath(join(root, "catalog"));
  const a = await dispatch(["catalog", folder, "postgresql.json"]),
    b = await dispatch([
      "compare",
      folder,
      "postgresql.json",
      "postgresql.json",
    ]);
  assert.equal(a.code, 3);
  assert.equal(b.code, 3);
  assert.equal(JSON.parse(a.stdout).tables, 1);
  assert.ok(!a.stdout.includes("orders"));
  assert.equal(JSON.parse(b.stdout).comparable, true);
  assert.equal(JSON.parse(b.stdout).counts["metadata-changed"], 0);
});
test("ledger comparison exposes counts and no filename", async () => {
  const r = await dispatch(["ledger", root, "persistivo.json", "ledger.json"]);
  assert.equal(r.code, 3);
  assert.equal(JSON.parse(r.stdout).counts.NOT_LISTED_AS_APPLIED, 2);
  assert.ok(!r.stdout.includes(".sql"));
});
test("unsafe requests reject without echoes", async () => {
  for (const args of [
    ["execute", root, "persistivo.json"],
    ["report", root, "persistivo.json", "html"],
    ["catalog", root, "../SECRET_CANARY.json"],
  ]) {
    const r = await dispatch(args);
    assert.ok([2, 4].includes(r.code));
    assert.equal(r.stdout, "");
    assert.ok(!r.stderr.includes("SECRET_CANARY"));
  }
});
test("CLI process preserves exit codes", () => {
  const r = spawnSync(
    process.execPath,
    ["dist/packages/cli/src/main.js", "gate", root, "persistivo.json"],
    { encoding: "utf8" },
  );
  assert.equal(r.status, 3);
  assert.equal(JSON.parse(r.stdout).verdict, "INCONCLUSIVE");
});
test("malformed configuration does not leak input", async () => {
  const folder = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-cli-")),
  );
  try {
    await writeFile(join(folder, "bad.json"), '{"password":"SECRET_CANARY"}');
    const r = await dispatch(["validate", folder, "bad.json"]);
    assert.equal(r.code, 4);
    assert.ok(!r.stderr.includes("SECRET_CANARY"));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
