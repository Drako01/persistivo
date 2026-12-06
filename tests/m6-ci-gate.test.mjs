import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { offlineCiGate } from "../tools/ci/metadata-gate.mjs";
test("CI gate emits bounded redacted summary and rejects unsafe mode", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-ci-")));
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "config.json"),
      JSON.stringify({
        schemaVersion: 1,
        engine: "sqlite",
        version: "3.49.1",
        directory: "migrations",
        mode: "offline",
      }),
    );
    await writeFile(
      join(root, "migrations", "001_drop.sql"),
      "DROP TABLE secret_canary;",
    );
    const result = await offlineCiGate([root, "project", "config.json"]);
    assert.equal(result.verdict, "FAIL");
    assert.equal(result.sourceExitCode, 1);
    assert.equal(result.publicationAuthorized, false);
    assert.doesNotMatch(
      JSON.stringify(result),
      /secret_canary|001_drop|config.json/,
    );
    await assert.rejects(
      offlineCiGate([root, "relational-rehearse", "config.json"]),
    );
    await assert.rejects(offlineCiGate([root, "project", "../config.json"]));
    const missing = await offlineCiGate([root, "project", "missing.json"]);
    assert.equal(missing.verdict, "BLOCKED");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
