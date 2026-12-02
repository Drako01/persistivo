import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  mkdir,
  writeFile,
  rm,
  readdir,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  prepareReleaseDossier,
  reviewReleaseDossier,
} from "../dist/packages/adapters/src/release-dossier.js";
import { parseReleaseSelection } from "../dist/packages/core/src/release-readiness.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const selection = {
  schemaVersion: 1,
  kind: "release-selection",
  project: "config.json",
  policy: null,
  draft: null,
  suite: null,
  statementRunId: null,
};
test("release preparation produces exact draft only and roundtrips", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-prepare-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "1_a.sql"),
      "CREATE TABLE example (id integer);",
    );
    await writeFile(
      join(root, "config.json"),
      JSON.stringify({
        schemaVersion: 1,
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
        mode: "offline",
      }),
    );
    await writeFile(join(root, "selection.json"), JSON.stringify(selection));
    const before = (await readdir(root)).sort();
    const d = await prepareReleaseDossier(root, "selection.json");
    assert.deepEqual((await readdir(root)).sort(), before);
    const cli = await dispatch(["release-prepare", root, "selection.json"]);
    assert.equal(cli.code, 4);
    assert.deepEqual(JSON.parse(cli.stdout), d);
    await writeFile(join(root, "dossier.json"), JSON.stringify(d));
    assert.equal(
      (await reviewReleaseDossier(root, "dossier.json")).counts.matched,
      2,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
for (const patch of [
  { suite: "suite.json" },
  { statementRunId: "a".repeat(32) },
  { project: "../config.json" },
  { policy: "CONFIG.json" },
  { sql: "CANARY" },
])
  test(
    "release selection rejects unsafe or unbound reference " +
      Object.keys(patch)[0],
    () =>
      assert.throws(() => parseReleaseSelection({ ...selection, ...patch })),
  );
