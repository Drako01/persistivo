import { consumerPins } from "./consumer-pins.mjs";
// Explicit owner opt-in: run against a separately trusted, built Vinculivo checkout.
// No download, build, repository mutation or activation of VS Code extensions.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { dispatch } from "../../dist/packages/cli/src/commands.js";

const [checkout, ...rest] = process.argv.slice(2);
if (!checkout || rest.length)
  throw Error("Usage: test-vinculivo-contract TRUSTED_BUILT_CHECKOUT");
const root = await realpath(checkout);
const git = (...args) => execFileSync("git", args, {
  cwd: root, encoding: "utf8", timeout: 5000,
}).trim();
const expected = consumerPins.vinculivo;
assert.equal(git("rev-parse", "HEAD"), expected);
assert.equal(git("status", "--porcelain"), "");
const modulePath = await realpath(join(root, "dist", "intelligence.js"));
assert.equal(modulePath, join(root, "dist", "intelligence.js"));
const { normalizeEvidenceReport } = await import(pathToFileURL(modulePath).href);
assert.equal(typeof normalizeEvidenceReport, "function");

const project = await realpath(await mkdtemp(join(tmpdir(), "persistivo-vinculivo-")));
try {
  const sql = "CREATE TABLE sample (id INTEGER PRIMARY KEY);";
  await writeFile(join(project, "V1__sample.sql"), sql);
  await writeFile(join(project, "manifest.json"), JSON.stringify({
    schemaVersion: 1,
    kind: "framework-sql-export",
    framework: "flyway",
    engine: "postgresql",
    version: "16.16",
    entries: [{
      id: "1", path: "V1__sample.sql",
      sha256: createHash("sha256").update(sql).digest("hex"), dependsOn: [],
    }],
  }));
  const result = await dispatch(["exchange-vinculivo", project, "manifest.json"]);
  assert.equal(result.stderr, "");
  const raw = JSON.parse(result.stdout);
  const observed = normalizeEvidenceReport(raw, "persistivo-evidence.json", new Date().toISOString());
  assert.equal(observed.provider, "Persistivo");
  assert.equal(observed.title, raw.title);
  assert.match(observed.summary, /external-unverified/);
  assert.equal(observed.sha, undefined);
  assert.equal(git("rev-parse", "HEAD"), expected);
  assert.equal(git("status", "--porcelain"), "");
  console.log(JSON.stringify({ consumer: "vinculivo", sourceSha: expected, contract: "vinculivo-evidence-v1", result: "PASS" }));
} finally {
  await rm(project, { recursive: true, force: true });
}
