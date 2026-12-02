import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  realpath,
  readFile,
  writeFile,
  readdir,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEngineProjectConfig } from "../dist/packages/core/src/engine-project-config.js";
import {
  saveNewEngineConfiguration,
  engineConfigFilename,
} from "../dist/packages/adapters/src/engine-config-publication.js";
import { analyzeEngineProject } from "../dist/packages/adapters/src/engine-project.js";

const config = {
  schemaVersion: 1,
  engine: "sqlite",
  version: "3.49.1",
  directory: "migrations",
  mode: "offline",
};
test("engine configuration parser shares bounded offline contract", () => {
  assert.deepEqual(parseEngineProjectConfig(config, true), config);
  assert.equal(
    parseEngineProjectConfig({ ...config, version: "3.10.0" }).version,
    "3.10.0",
  );
  for (const bad of [
    { ...config, mode: "production" },
    { ...config, directory: "../outside" },
    { ...config, credentials: "CANARY" },
    { ...config, engine: "unknown" },
  ])
    assert.throws(() => parseEngineProjectConfig(bad));
  assert.throws(() =>
    parseEngineProjectConfig({ ...config, version: "3.10.0" }, true),
  );
});
test("explicit config publication is create-only and immediately usable by the existing analyzer", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-onboarding-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "001_init.sql"),
      "CREATE TABLE items (id INTEGER PRIMARY KEY);",
    );
    await assert.rejects(
      () => saveNewEngineConfiguration(root, config, () => false),
      /CANCELLED/,
    );
    assert.deepEqual(await readdir(root), ["migrations"]);
    const saved = await saveNewEngineConfiguration(root, config);
    assert.equal(saved.created, true);
    assert.equal(saved.file, engineConfigFilename);
    const before = await readFile(join(root, saved.file), "utf8");
    const report = await analyzeEngineProject(root, saved.file);
    assert.equal(report.configSha256, saved.sha256);
    assert.equal(report.report.migrations.length, 1);
    await assert.rejects(() =>
      saveNewEngineConfiguration(root, {
        ...config,
        engine: "mysql",
        version: "8.4.4",
      }),
    );
    assert.equal(await readFile(join(root, saved.file), "utf8"), before);
    assert.ok(
      !(await readdir(root)).some((name) =>
        name.startsWith(".persistivo-config-"),
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
