import test from "node:test";
import assert from "node:assert/strict";
import { parseLiquibaseText } from "../dist/packages/core/src/liquibase-text.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const xml =
  '<databaseChangeLog><changeSet id="001" author="owner"><sqlFile path="initial.sql" relativeToChangelogFile="true"/></changeSet></databaseChangeLog>';
const yaml = [
  "databaseChangeLog:",
  "  - changeSet:",
  "      id: '001'",
  "      author: owner",
  "      changes:",
  "        - sqlFile:",
  "            path: initial.sql",
  "            relativeToChangelogFile: true",
].join("\n");

test("XML and YAML restricted native changelogs preserve identities and reject active content", () => {
  assert.deepEqual(
    parseLiquibaseText(xml, "xml", "16.16"),
    parseLiquibaseText(yaml, "yaml", "16.16"),
  );
  assert.throws(() =>
    parseLiquibaseText(
      '<!DOCTYPE x SYSTEM "file:///secret">' + xml,
      "xml",
      "16.16",
    ),
  );
  assert.throws(() =>
    parseLiquibaseText(
      xml.replace("initial.sql", "../initial.sql"),
      "xml",
      "16.16",
    ),
  );
  assert.throws(() =>
    parseLiquibaseText(xml.replace("<sqlFile", "<include"), "xml", "16.16"),
  );
  assert.throws(() =>
    parseLiquibaseText(
      yaml.replace("author: owner", "author: *alias"),
      "yaml",
      "16.16",
    ),
  );
});

test("CLI binds both source formats to the same local SQL digest", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-liquibase-")),
  );
  try {
    await writeFile(join(root, "initial.sql"), "CREATE TABLE orders(id int);");
    await writeFile(join(root, "changes.xml"), xml);
    await writeFile(join(root, "changes.yaml"), yaml);
    const x = await dispatch([
      "liquibase-text-manifest",
      root,
      "changes.xml",
      "16.16",
    ]);
    const y = await dispatch([
      "liquibase-text-manifest",
      root,
      "changes.yaml",
      "16.16",
    ]);
    assert.equal(x.stderr, "");
    assert.equal(y.stderr, "");
    assert.deepEqual(JSON.parse(x.stdout), JSON.parse(y.stdout));
    assert.equal(JSON.parse(x.stdout).entries[0].id, "owner.001");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Liquibase binds nested changelog-relative SQL and all declared relational dialects", async () => {
  const { mkdir } = await import("node:fs/promises");
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-liquibase-matrix-")),
  );
  try {
    await mkdir(join(root, "db"));
    await writeFile(
      join(root, "db", "initial.sql"),
      "CREATE TABLE orders(id int);",
    );
    const json = {
      databaseChangeLog: [
        {
          changeSet: {
            id: "001",
            author: "owner",
            changes: [
              {
                sqlFile: { path: "initial.sql", relativeToChangelogFile: true },
              },
            ],
          },
        },
      ],
    };
    await writeFile(join(root, "db", "changes.xml"), xml);
    await writeFile(join(root, "db", "changes.yaml"), yaml);
    await writeFile(join(root, "db", "changes.json"), JSON.stringify(json));
    for (const [engine, version] of [
      ["postgresql", "16.16"],
      ["mysql", "8.4.4"],
      ["mariadb", "11.4.5"],
      ["sqlite", "3.49.1"],
    ]) {
      const results = [];
      for (const file of ["changes.xml", "changes.yaml", "changes.json"]) {
        const response = await dispatch([
          "liquibase-text-manifest",
          root,
          "db/" + file,
          version,
          engine,
        ]);
        assert.equal(response.stderr, "");
        const manifest = JSON.parse(response.stdout);
        assert.equal(manifest.engine, engine);
        assert.equal(manifest.entries[0].path, "db/initial.sql");
        results.push(manifest);
      }
      assert.deepEqual(results[0], results[1]);
      assert.deepEqual(results[1], results[2]);
      await writeFile(join(root, "framework.json"), JSON.stringify(results[0]));
      const analyzed = await dispatch([
        "engine-framework",
        root,
        "framework.json",
      ]);
      assert.equal(analyzed.stderr, "");
      assert.equal(JSON.parse(analyzed.stdout).profile.family, engine);
    }
    assert.equal(
      (
        await dispatch([
          "liquibase-text-manifest",
          root,
          "../changes.xml",
          "16.16",
        ])
      ).stdout,
      "",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Liquibase publication binds changelog bytes even when normalized SQL manifest is identical", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-liquibase-publish-")),
  );
  try {
    await writeFile(join(root, "initial.sql"), "CREATE TABLE t(id INT);");
    await writeFile(join(root, "changes.xml"), xml);
    const args = [root, "changes.xml", "16.16", "postgresql"];
    const preview = async () =>
      JSON.parse(
        (await dispatch(["liquibase-manifest-preview", ...args])).stdout,
      );
    const first = await preview();
    await writeFile(join(root, "changes.xml"), xml + "\n");
    const second = await preview();
    assert.deepEqual(first.manifest, second.manifest);
    assert.notEqual(first.approvalSha256, second.approvalSha256);
    assert.equal(
      (
        await dispatch([
          "liquibase-manifest-publish",
          ...args,
          first.approvalSha256,
        ])
      ).code,
      4,
    );
    assert.equal(
      (
        await dispatch([
          "liquibase-manifest-publish",
          ...args,
          second.approvalSha256,
        ])
      ).code,
      0,
    );
    assert.equal(
      (await dispatch(["engine-framework", root, "framework.json"])).stderr,
      "",
    );
    assert.equal(
      (
        await dispatch([
          "liquibase-manifest-publish",
          ...args,
          second.approvalSha256,
        ])
      ).code,
      4,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("SQL Server Liquibase XML, YAML and JSON publish exact bound phases for static review", async () => {
  const { readFile } = await import("node:fs/promises");
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-liquibase-tsql-")),
  );
  try {
    await writeFile(
      join(root, "initial.sql"),
      "CREATE TABLE dbo.private_canary(id INT);\nGO\nCREATE INDEX idx ON dbo.private_canary(id);",
    );
    const json = {
      databaseChangeLog: [
        {
          changeSet: {
            id: "001",
            author: "owner",
            changes: [
              {
                sqlFile: {
                  path: "initial.sql",
                  relativeToChangelogFile: true,
                },
              },
            ],
          },
        },
      ],
    };
    await writeFile(join(root, "changes.xml"), xml);
    await writeFile(join(root, "changes.yaml"), yaml);
    await writeFile(join(root, "changes.json"), JSON.stringify(json));
    const version = "16.0.1000.6";
    const manifests = [];
    for (const file of ["changes.xml", "changes.yaml", "changes.json"]) {
      const response = await dispatch([
        "liquibase-text-manifest",
        root,
        file,
        version,
        "sqlserver",
      ]);
      assert.equal(response.stderr, "");
      const manifest = JSON.parse(response.stdout);
      assert.equal(manifest.kind, "framework-phase-selection");
      assert.equal(manifest.entries[0].down, null);
      manifests.push(manifest);
    }
    assert.deepEqual(manifests[0], manifests[1]);
    assert.deepEqual(manifests[1], manifests[2]);
    const args = [root, "changes.xml", version, "sqlserver"];
    const preview = async () =>
      JSON.parse(
        (await dispatch(["liquibase-manifest-preview", ...args])).stdout,
      );
    const first = await preview();
    assert.equal(first.outputFile, "framework-phases.json");
    await writeFile(join(root, "changes.xml"), xml + "\n");
    const second = await preview();
    const publish = (approval) =>
      dispatch(["liquibase-manifest-publish", ...args, approval]);
    assert.equal((await publish(first.approvalSha256)).code, 4);
    assert.equal((await publish(second.approvalSha256)).code, 0);
    const bytes = await readFile(join(root, "framework-phases.json"));
    assert.equal((await publish(second.approvalSha256)).code, 4);
    assert.deepEqual(
      await readFile(join(root, "framework-phases.json")),
      bytes,
    );
    const result = await dispatch([
      "framework-phase-review",
      root,
      "framework-phases.json",
    ]);
    assert.equal(result.stderr, "");
    const report = JSON.parse(result.stdout);
    assert.equal(report.sourceBound, true);
    assert.equal(report.profile.family, "sqlserver");
    assert.equal(report.migrations[0].upReview.statements, 2);
    assert.equal(report.migrations[0].rollback, "unknown");
    assert.equal(report.executable, false);
    assert.doesNotMatch(result.stdout, /private_canary/);
    for (const locale of ["en", "es-AR", "pt-BR"])
      assert.ok(
        projectProductResult(locale, "frameworkPhases", report).tables.some(
          (table) => table.sourceLinked,
        ),
      );
    await writeFile(
      join(root, "initial.sql"),
      "DROP TABLE dbo.private_canary;",
    );
    assert.equal(
      (
        await dispatch([
          "framework-phase-review",
          root,
          "framework-phases.json",
        ])
      ).code,
      4,
    );
    assert.throws(() => parseLiquibaseText(xml, "xml", "8.0.1", "mongodb"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Liquibase rollback phase binds XML and YAML across five SQL engines", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-liquibase-rollback-")),
  );
  try {
    const xmlDown = xml.replace(
      "</changeSet>",
      '<rollback><sqlFile path="undo.sql" relativeToChangelogFile="true"/></rollback></changeSet>',
    );
    const yamlDown =
      yaml +
      "\n" +
      [
        "      rollback:",
        "        - sqlFile:",
        "            path: undo.sql",
        "            relativeToChangelogFile: true",
      ].join("\n");
    await writeFile(join(root, "initial.sql"), "CREATE TABLE sample(id INT);");
    await writeFile(join(root, "undo.sql"), "DROP TABLE sample;");
    await writeFile(join(root, "changes.xml"), xmlDown);
    await writeFile(join(root, "changes.yaml"), yamlDown);
    for (const [engine, version] of [
      ["postgresql", "16.16"],
      ["mysql", "8.4.4"],
      ["mariadb", "11.4.5"],
      ["sqlite", "3.49.1"],
      ["sqlserver", "16.0.1000.6"],
    ]) {
      const results = [];
      for (const file of ["changes.xml", "changes.yaml"]) {
        const response = await dispatch([
          "liquibase-text-manifest",
          root,
          file,
          version,
          engine,
        ]);
        assert.equal(response.stderr, "");
        const manifest = JSON.parse(response.stdout);
        assert.equal(manifest.kind, "framework-phase-selection");
        assert.equal(manifest.entries[0].down, "undo.sql");
        results.push(manifest);
      }
      assert.deepEqual(results[0], results[1]);
    }
    const args = [root, "changes.xml", "16.16", "postgresql"];
    const preview = JSON.parse(
      (await dispatch(["liquibase-manifest-preview", ...args])).stdout,
    );
    assert.equal(preview.outputFile, "framework-phases.json");
    await writeFile(join(root, "undo.sql"), "DROP TABLE IF EXISTS sample;");
    assert.equal(
      (
        await dispatch([
          "liquibase-manifest-publish",
          ...args,
          preview.approvalSha256,
        ])
      ).code,
      4,
    );
    assert.throws(() => parseLiquibaseText(xmlDown, "xml", "16.16"));
    assert.throws(() =>
      parseLiquibaseText(
        xmlDown.replace("undo.sql", "../outside.sql"),
        "xml",
        "16.16",
        "postgresql",
        true,
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
