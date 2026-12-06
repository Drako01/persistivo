import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  lookupStage,
  recordStage,
  replayLines,
  stageKey,
} from "../tools/validation/stage-evidence.mjs";

const tree = (blob) => () => `100644 blob ${blob} packages/core/a.ts\n`;
const base = {
  platform: "wsl",
  stage: "docker-mysql",
  fn: "docker_mysql () { node tools/relational/test-server-real.mjs mysql; }",
  environment: "node=v22.16.0 images=sha256:abc",
  paths: ["packages/core", "tools/relational"],
  git: tree("a".repeat(40)),
};
const sourceSha = "1".repeat(40);

test("a stage key changes with its function, environment, inputs or identity only", () => {
  const key = stageKey(base);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.equal(stageKey({ ...base }), key);
  for (const changed of [
    { fn: base.fn + " " },
    { environment: "node=v22.16.0 images=sha256:abd" },
    { git: tree("b".repeat(40)) },
    { stage: "docker-mariadb" },
    { platform: "windows" },
  ])
    assert.notEqual(stageKey({ ...base, ...changed }), key);
  // The commit itself is not an input: an identical tree on another SHA keeps the key.
  let requested;
  stageKey({
    ...base,
    git: (args) => ((requested = args), tree("a".repeat(40))()),
  });
  assert.deepEqual(requested, [
    "ls-tree",
    "-r",
    "--full-tree",
    "HEAD",
    "--",
    ...base.paths,
  ]);
  for (const bad of [
    { stage: "../escape" },
    { paths: [] },
    { paths: ["--output=x"] },
    { fn: "" },
    { git: () => "" },
  ])
    assert.throws(() => stageKey({ ...base, ...bad }), /STAGE_EVIDENCE_/);
});

test("only an intact passed record for the exact key is reused, with its markers", async () => {
  const store = await mkdtemp(join(tmpdir(), "persistivo-stage-"));
  const key = stageKey(base);
  const at = { store, platform: base.platform, stage: base.stage, key };
  assert.equal(lookupStage(at), null);
  const output = Buffer.from(
    "noise\nMYSQL_TLS=PASS\n  INDENTED=no\nM4_MYSQL_REAL=PASS\n",
  );
  recordStage({
    ...at,
    sourceSha,
    output,
    now: new Date("2026-12-06T00:00:00Z"),
  });
  const record = lookupStage(at);
  assert.deepEqual(record.markers, ["MYSQL_TLS=PASS", "M4_MYSQL_REAL=PASS"]);
  assert.deepEqual(replayLines(record), [
    `STAGE_REUSED=docker-mysql FROM_SHA=${sourceSha} KEY=${key} RECORDED_AT=2026-12-06T00:00:00.000Z`,
    "MYSQL_TLS=PASS",
    "M4_MYSQL_REAL=PASS",
  ]);
  assert.equal(lookupStage({ ...at, key: "f".repeat(64) }), null);
  assert.equal(lookupStage({ ...at, stage: "docker-mariadb" }), null);

  // Tampered retained output or record invalidates reuse.
  const dir = join(store, base.platform, base.stage);
  await writeFile(join(dir, key + ".out"), "MYSQL_TLS=PASS\n");
  assert.equal(lookupStage(at), null);
  recordStage({ ...at, sourceSha, output });
  const json = JSON.parse(await readFile(join(dir, key + ".json"), "utf8"));
  await writeFile(
    join(dir, key + ".json"),
    JSON.stringify({ ...json, result: "FAIL" }),
  );
  assert.equal(lookupStage(at), null);
  assert.throws(
    () => recordStage({ ...at, sourceSha: "main", output }),
    /STAGE_EVIDENCE_RECORD_INPUT/,
  );
});

test("the store keeps a bounded number of records per stage", async () => {
  const store = await mkdtemp(join(tmpdir(), "persistivo-stage-"));
  for (let i = 0; i < 23; i++)
    recordStage({
      store,
      platform: "windows",
      stage: "quality",
      key: i.toString(16).padStart(64, "0"),
      sourceSha,
      output: Buffer.from("V1_OFFLINE_QUALITY=PASS\n"),
    });
  const files = await readdir(join(store, "windows", "quality"));
  assert.equal(files.filter((f) => f.endsWith(".json")).length, 20);
  assert.equal(files.filter((f) => f.endsWith(".out")).length, 20);
});
