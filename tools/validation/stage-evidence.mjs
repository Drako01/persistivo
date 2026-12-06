// Local stage evidence for the validation runners: resume after a failure and
// reuse a stage whose inputs are byte-identical. Never publishes or mutates Git.
//
// A stage key binds: platform, stage id, the stage's shell function body, an
// environment fingerprint (toolchain, images, native clients) and the committed
// tree entries (blob ids) of the stage's declared input paths. Any change to
// one of them yields a new key, so the stage runs again.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const id = /^[a-z0-9][a-z0-9-]{0,40}$/;
const hex = /^[a-f0-9]{64}$/;
const sha1 = /^[a-f0-9]{40}$/;
const marker = /^[A-Z][A-Z0-9_]*=\S/;
const keep = 20;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fail = (reason) => { throw Error("STAGE_EVIDENCE_" + reason); };

export function evidenceStore(env = process.env) {
  return resolve(env.PERSISTIVO_VALIDATION_STORE || join(env.XDG_CACHE_HOME || join(homedir(), ".cache"), "persistivo-validation"));
}

function stageDir(store, platform, stage) {
  if (!id.test(platform) || !id.test(stage)) fail("ID");
  return join(store, platform, stage);
}

export function stageKey({ platform, stage, fn, environment, paths, git }) {
  if (!id.test(platform) || !id.test(stage)) fail("ID");
  if (typeof fn !== "string" || !fn.trim()) fail("FUNCTION");
  if (typeof environment !== "string") fail("ENVIRONMENT");
  if (!Array.isArray(paths) || !paths.length || paths.some((p) => typeof p !== "string" || !p || p.startsWith("-")))
    fail("PATHS");
  // ls-tree lists committed blob ids; the runners require a clean tree, so these are the bytes under test.
  const tree = git(["ls-tree", "-r", "--full-tree", "HEAD", "--", ...paths]);
  if (!tree.trim()) fail("EMPTY_INPUTS");
  return sha256(JSON.stringify({ schemaVersion: 1, platform, stage, fn, environment, tree }));
}

export function recordStage({ store, platform, stage, key, sourceSha, output, now = new Date() }) {
  if (!hex.test(key) || !sha1.test(sourceSha) || !Buffer.isBuffer(output)) fail("RECORD_INPUT");
  const dir = stageDir(store, platform, stage);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const markers = output.toString("utf8").split(/\r?\n/).filter((line) => marker.test(line));
  const record = { schemaVersion: 1, platform, stage, key, sourceSha, result: "PASS",
    outputSha256: sha256(output), markers, recordedAt: now.toISOString() };
  const tmp = join(dir, `.${key}.${process.pid}.tmp`);
  writeFileSync(tmp + ".out", output, { mode: 0o600 });
  renameSync(tmp + ".out", join(dir, key + ".out"));
  writeFileSync(tmp, JSON.stringify(record, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, join(dir, key + ".json"));
  prune(dir);
  return record;
}

function prune(dir) {
  const records = readdirSync(dir).filter((name) => /^[a-f0-9]{64}\.json$/.test(name))
    .map((name) => ({ name, at: statSync(join(dir, name)).mtimeMs })).sort((a, b) => b.at - a.at);
  for (const { name } of records.slice(keep)) {
    rmSync(join(dir, name), { force: true });
    rmSync(join(dir, name.replace(/\.json$/, ".out")), { force: true });
  }
}

/** Returns the passed record for exactly this key, or null. A record whose
 * retained output no longer matches its digest is treated as absent. */
export function lookupStage({ store, platform, stage, key }) {
  if (!hex.test(key)) fail("KEY");
  const dir = stageDir(store, platform, stage);
  let record, output;
  try {
    record = JSON.parse(readFileSync(join(dir, key + ".json"), "utf8"));
    output = readFileSync(join(dir, key + ".out"));
  } catch {
    return null;
  }
  if (record?.schemaVersion !== 1 || record.platform !== platform || record.stage !== stage || record.key !== key ||
      record.result !== "PASS" || !sha1.test(record.sourceSha ?? "") || record.outputSha256 !== sha256(output) ||
      !Array.isArray(record.markers))
    return null;
  return record;
}

export function replayLines(record) {
  return [`STAGE_REUSED=${record.stage} FROM_SHA=${record.sourceSha} KEY=${record.key} RECORDED_AT=${record.recordedAt}`,
    ...record.markers];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, platform, stage, ...rest] = process.argv.slice(2);
  const store = evidenceStore();
  const git = (args) => execFileSync("git", args, { encoding: "utf8", timeout: 30000, maxBuffer: 64 * 1024 * 1024 });
  if (command === "key") {
    console.log(stageKey({ platform, stage, paths: rest, git,
      fn: process.env.PERSISTIVO_STAGE_FN, environment: process.env.PERSISTIVO_STAGE_ENV ?? "" }));
  } else if (command === "lookup" && rest.length === 1) {
    const record = lookupStage({ store, platform, stage, key: rest[0] });
    if (!record) process.exit(1);
    console.log(replayLines(record).join("\n"));
  } else if (command === "record" && rest.length === 3) {
    const [key, sourceSha, outputFile] = rest;
    recordStage({ store, platform, stage, key, sourceSha, output: readFileSync(outputFile) });
  } else {
    fail("USAGE: key PLATFORM STAGE PATH... | lookup PLATFORM STAGE KEY | record PLATFORM STAGE KEY SOURCE_SHA OUTPUT_FILE");
  }
}
