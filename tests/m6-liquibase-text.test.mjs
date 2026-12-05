import test from "node:test";
import assert from "node:assert/strict";
import { parseLiquibaseText } from "../dist/packages/core/src/liquibase-text.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const xml = '<databaseChangeLog><changeSet id="001" author="owner"><sqlFile path="initial.sql" relativeToChangelogFile="true"/></changeSet></databaseChangeLog>';
const yaml = ["databaseChangeLog:", "  - changeSet:", "      id: '001'", "      author: owner", "      changes:", "        - sqlFile:", "            path: initial.sql", "            relativeToChangelogFile: true"].join("\n");

test("XML and YAML restricted native changelogs preserve identities and reject active content", () => {
  assert.deepEqual(parseLiquibaseText(xml, "xml", "16.16"), parseLiquibaseText(yaml, "yaml", "16.16"));
  assert.throws(() => parseLiquibaseText('<!DOCTYPE x SYSTEM "file:///secret">' + xml, "xml", "16.16"));
  assert.throws(() => parseLiquibaseText(xml.replace('initial.sql', '../initial.sql'), "xml", "16.16"));
  assert.throws(() => parseLiquibaseText(xml.replace('<sqlFile', '<include'), "xml", "16.16"));
  assert.throws(() => parseLiquibaseText(yaml.replace("author: owner", "author: *alias"), "yaml", "16.16"));
});

test("CLI binds both source formats to the same local SQL digest", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-liquibase-")));
  try {
    await writeFile(join(root, "initial.sql"), "CREATE TABLE orders(id int);");
    await writeFile(join(root, "changes.xml"), xml);
    await writeFile(join(root, "changes.yaml"), yaml);
    const x = await dispatch(["liquibase-text-manifest", root, "changes.xml", "16.16"]);
    const y = await dispatch(["liquibase-text-manifest", root, "changes.yaml", "16.16"]);
    assert.equal(x.stderr, "");
    assert.equal(y.stderr, "");
    assert.deepEqual(JSON.parse(x.stdout), JSON.parse(y.stdout));
    assert.equal(JSON.parse(x.stdout).entries[0].id, "owner.001");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
