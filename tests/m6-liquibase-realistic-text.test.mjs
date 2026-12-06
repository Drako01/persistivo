import test from "node:test";
import assert from "node:assert/strict";
import { parseLiquibaseText } from "../dist/packages/core/src/liquibase-text.js";

test("standard XML schema declarations are accepted without external resolution", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog"
 xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
 xsi:schemaLocation="http://www.liquibase.org/xml/ns/dbchangelog
 https://www.liquibase.org/xml/ns/dbchangelog/dbchangelog-4.27.xsd">
 <changeSet author="owner" id="1"><sqlFile relativeToChangelogFile="true" path="sql/001.sql"/></changeSet>
</databaseChangeLog>`;
  assert.deepEqual(parseLiquibaseText(xml, "xml", "16.16").entries, [
    { id: "owner.1", path: "sql/001.sql" },
  ]);
  assert.throws(() =>
    parseLiquibaseText(
      xml.replace(
        "https://www.liquibase.org/xml/ns/dbchangelog/dbchangelog-4.27.xsd",
        "https://example.com/remote.xsd",
      ),
      "xml",
      "16.16",
    ),
  );
  assert.throws(() =>
    parseLiquibaseText(
      xml.replace("<changeSet", "<include file='remote.xml'/><changeSet"),
      "xml",
      "16.16",
    ),
  );
});

test("YAML supports comment-only lines and either identity/SQL property order", () => {
  const yaml = `# explicit exported SQL
databaseChangeLog:
  - changeSet:
      author: owner
      id: "1"
      changes:
        - sqlFile:
            relativeToChangelogFile: true
            path: sql/001.sql
`;
  assert.deepEqual(parseLiquibaseText(yaml, "yaml", "16.16").entries, [
    { id: "owner.1", path: "sql/001.sql" },
  ]);
  assert.throws(() =>
    parseLiquibaseText(yaml.replace('id: "1"', "id: *alias"), "yaml", "16.16"),
  );
  assert.throws(() =>
    parseLiquibaseText(
      yaml.replace("path: sql/001.sql", "path: ../outside.sql"),
      "yaml",
      "16.16",
    ),
  );
});
