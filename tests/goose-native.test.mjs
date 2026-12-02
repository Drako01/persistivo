import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parseGooseSections,
  gooseVersion,
} from "../dist/packages/core/src/goose-native.js";
import { reviewGoose } from "../dist/packages/adapters/src/goose-analysis.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const source =
  "-- +goose Up\nCREATE TABLE x (id integer);\n-- +goose Down\nDROP TABLE x;\n";
test("Goose native Up and Down remain separately scoped and blocked", async () => {
  const r = await reviewGoose(
    await realpath("fixtures"),
    "goose-native-selection.json",
  );
  assert.equal(r.upStatements, 1);
  assert.equal(r.downStatements, 1);
  assert.equal(r.downAuthorized, false);
  assert.equal(r.files[0].down.critical, 1);
  assert.doesNotMatch(
    JSON.stringify(r),
    /goose_example|CREATE TABLE|DROP TABLE/,
  );
  assert.equal(
    (
      await dispatch([
        "goose-review",
        await realpath("fixtures"),
        "goose-native-selection.json",
      ])
    ).code,
    4,
  );
  assert.equal(gooseVersion("001_example.sql"), "1");
});
for (const bad of [
  source.replace("Up", "Down"),
  source.replace("-- +goose Down", "-- +goose NO TRANSACTION\n-- +goose Down"),
  source.replace("CREATE TABLE x (id integer);", "SELECT 'open"),
  source.replace("DROP TABLE x;", "DROP TABLE x"),
  source.replace("CREATE TABLE x (id integer);", "/*"),
  source.replace("CREATE TABLE x (id integer);", "SELECT $$"),
  source.replace("CREATE TABLE x (id integer);", ""),
  "SELECT 1;\n" + source,
])
  test(
    "ambiguous Goose section blocked " + JSON.stringify(bad).slice(0, 60),
    () => assert.throws(() => parseGooseSections(bad)),
  );
test("Goose rejects duplicate numeric aliases and traversal", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-goose-")),
  );
  try {
    for (const paths of [["001_x.sql", "1_y.sql"], ["../x.sql"]]) {
      await writeFile(
        join(root, "selection.json"),
        JSON.stringify({
          schemaVersion: 1,
          kind: "goose-native-selection",
          version: "16.16",
          paths,
        }),
      );
      await assert.rejects(reviewGoose(root, "selection.json"));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
