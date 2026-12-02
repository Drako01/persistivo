import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseLiquibaseChangelog } from "../dist/packages/core/src/liquibase-native.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const change = (id, path, author = "team") => ({
  changeSet: {
    id,
    author,
    changes: [{ sqlFile: { path, relativeToChangelogFile: true } }],
  },
});
const log = (databaseChangeLog) => ({ databaseChangeLog });
test("native Liquibase JSON preserves declared changeset order and composite IDs", () => {
  const r = parseLiquibaseChangelog(
    log([change("second", "b.sql"), change("first", "a.sql")]),
    "16.16",
  );
  assert.deepEqual(
    r.entries.map((e) => e.id),
    ["team.second", "team.first"],
  );
});
test("Liquibase blocks includes, dynamic paths, repeated IDs/files, rollbacks and unreviewed SQL", () => {
  for (const rows of [
    [{ include: { file: "evil.xml" } }],
    [change("a", "../outside.sql")],
    [change("a", "x.sql"), change("a", "y.sql")],
    [change("a", "x.sql"), change("b", "X.sql")],
    [{ changeSet: { ...change("a", "x.sql").changeSet, rollback: [] } }],
    [
      {
        changeSet: {
          ...change("a", "x.sql").changeSet,
          changes: [{ sql: { sql: "DROP TABLE a" } }],
        },
      },
    ],
  ])
    assert.throws(() => parseLiquibaseChangelog(log(rows), "16.16"));
});
test("Liquibase JSON generates exact hash manifest via CLI and never runs tool", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-liquibase-")),
  );
  try {
    await writeFile(join(root, "a.sql"), "CREATE TABLE a (id integer);");
    await writeFile(
      join(root, "changelog.json"),
      JSON.stringify(log([change("first", "a.sql")])),
    );
    const r = await dispatch([
      "liquibase-manifest",
      root,
      "changelog.json",
      "16.16",
    ]);
    assert.equal(r.code, 4);
    const m = JSON.parse(r.stdout);
    assert.equal(m.framework, "liquibase");
    assert.equal(m.entries[0].id, "team.first");
    assert.match(m.entries[0].sha256, /^[a-f0-9]{64}$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
