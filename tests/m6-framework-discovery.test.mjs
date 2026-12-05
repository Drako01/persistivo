import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { classifyFrameworkPaths } from "../dist/packages/core/src/framework-discovery.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";

test("native discovery sorts versioned migrations before repeatables and binds exact rollback pairs", () => {
  const flyway = classifyFrameworkPaths("flyway", [
    "sql/R__view.sql",
    "sql/V2__two.sql",
    "sql/V1__one.sql",
  ]);
  assert.deepEqual(
    flyway.migrations.map((m) => m.id),
    ["1", "2", "R__view"],
  );
  assert.throws(() =>
    classifyFrameworkPaths("flyway", ["V1__a.sql", "V1_0__b.sql"]),
  );
  const paired = classifyFrameworkPaths("go-migrate", [
    "001_a.up.sql",
    "001_a.down.sql",
    "003_b.up.sql",
  ]);
  assert.equal(paired.migrations[0].down, "001_a.down.sql");
  assert.deepEqual(paired.gaps, [{ after: "1", before: "3" }]);
  assert.throws(() =>
    classifyFrameworkPaths("go-migrate", ["001_a.up.sql", "001_b.down.sql"]),
  );
  assert.throws(() => classifyFrameworkPaths("go-migrate", ["001_a.down.sql"]));
  assert.throws(() => classifyFrameworkPaths("prisma", ["../migration.sql"]));
  assert.throws(() => classifyFrameworkPaths("typeorm", ["a.sql"]));
});

test("CLI discovers independent phases without exposing SQL or executing migration files", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-discover-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "001_orders.up.sql"),
      "CREATE TABLE private_canary(id int);",
    );
    await writeFile(
      join(root, "migrations", "001_orders.down.sql"),
      "DROP TABLE private_canary;",
    );
    const args = [
      "framework-discover",
      root,
      "go-migrate",
      "postgresql",
      "16.16",
      "migrations",
    ];
    const report = await dispatch(args);
    assert.equal(report.stderr, "");
    const result = JSON.parse(report.stdout);
    assert.equal(result.migrations[0].upReview.statements, 1);
    assert.equal(result.migrations[0].downReview.statements, 1);
    assert.equal(result.executable, false);
    assert.doesNotMatch(report.stdout, /private_canary/);
    await writeFile(
      join(root, "migrations", "002_script.py"),
      "raise RuntimeError()",
    );
    assert.equal(
      (await dispatch(args)).stderr,
      "FRAMEWORK_DISCOVERY_BLOCKED\n",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Goose native phases use each declared relational lexer and retain rollback source lines", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-goose-matrix-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const source =
      "-- +goose Up\nCREATE TABLE private_canary(id int);\n-- +goose Down\nDROP TABLE private_canary;\n";
    await writeFile(join(root, "migrations", "001_orders.sql"), source);
    for (const [engine, version] of [
      ["postgresql", "16.16"],
      ["mysql", "8.4.4"],
      ["mariadb", "11.4.5"],
      ["sqlite", "3.49.1"],
    ]) {
      const report = await dispatch([
        "framework-discover",
        root,
        "goose",
        engine,
        version,
        "migrations",
      ]);
      assert.equal(report.stderr, "");
      const migration = JSON.parse(report.stdout).migrations[0];
      assert.equal(migration.upReview.statements, 1);
      assert.equal(migration.downReview.statements, 1);
      assert.equal(migration.downReview.spans[0].line, 4);
      const selection = {
        schemaVersion: 1,
        kind: "framework-phase-selection",
        framework: "goose",
        engine,
        version,
        entries: [
          {
            id: "1",
            up: "migrations/001_orders.sql",
            down: null,
            dependsOn: [],
            nativeCombined: true,
          },
        ],
      };
      await writeFile(join(root, "phases.json"), JSON.stringify(selection));
      const phases = await dispatch([
        "framework-phase-review",
        root,
        "phases.json",
      ]);
      assert.equal(phases.stderr, "");
      assert.equal(JSON.parse(phases.stdout).rollbackVerified, false);
    }
    await writeFile(
      join(root, "migrations", "001_orders.sql"),
      source.replace("DROP TABLE private_canary;", "DELIMITER //"),
    );
    assert.equal(
      (
        await dispatch([
          "framework-discover",
          root,
          "goose",
          "mysql",
          "8.4.4",
          "migrations",
        ])
      ).stdout,
      "",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Flyway undo discovery pairs by normalized version without inferring repeatable rollback", () => {
  const result = classifyFrameworkPaths("flyway", [
    "V1__create.sql",
    "U1__undo.sql",
    "R__view.sql",
  ]);
  assert.equal(result.migrations[0].down, "U1__undo.sql");
  assert.equal(result.migrations[1].down, null);
  assert.throws(() =>
    classifyFrameworkPaths("flyway", ["U2__orphan.sql", "V1__create.sql"]),
  );
  assert.throws(() =>
    classifyFrameworkPaths("flyway", [
      "V1__create.sql",
      "U1__undo.sql",
      "U1_0__duplicate.sql",
    ]),
  );
});

test("discovery produces create-only phase selections bound to reviewed source bytes", async () => {
  const { discoverFramework } = await import(
    "../dist/packages/adapters/src/framework-discovery.js"
  );
  const { saveNewReviewedConfiguration } = await import(
    "../dist/packages/adapters/src/engine-config-publication.js"
  );
  const { reviewFrameworkPhases } = await import(
    "../dist/packages/adapters/src/framework-phase-review.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-bound-phases-")),
  );
  try {
    await mkdir(join(root, "sql"));
    await writeFile(
      join(root, "sql", "V1__create.sql"),
      "CREATE TABLE orders(id int);",
    );
    await writeFile(join(root, "sql", "U1__undo.sql"), "DROP TABLE orders;");
    const result = await discoverFramework(
      root,
      "flyway",
      "postgresql",
      "16.16",
      "sql",
    );
    assert.equal(result.phaseSelection.schemaVersion, 2);
    await saveNewReviewedConfiguration(
      root,
      "framework-phases.json",
      result.phaseSelection,
    );
    await assert.rejects(
      saveNewReviewedConfiguration(
        root,
        "framework-phases.json",
        result.phaseSelection,
      ),
    );
    assert.equal(
      (await reviewFrameworkPhases(root, "framework-phases.json")).sourceBound,
      true,
    );
    await writeFile(join(root, "sql", "U1__undo.sql"), "DROP TABLE another;");
    await assert.rejects(
      reviewFrameworkPhases(root, "framework-phases.json"),
      /FRAMEWORK_SOURCE_CHANGED/,
    );
    await writeFile(join(root, "sql", "R__view.sql"), "SELECT 1;");
    const repeated = await discoverFramework(
      root,
      "flyway",
      "postgresql",
      "16.16",
      "sql",
    );
    assert.equal(repeated.phaseSelection.entries.at(-1).id, "R__view");
    assert.equal(repeated.phaseSelection.entries.at(-1).down, null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Prisma lock binds the declared provider, including MariaDB's mysql provider, and discovery exposes private source slots", async () => {
  const { discoverFramework } = await import(
    "../dist/packages/adapters/src/framework-discovery.js"
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-prisma-lock-")),
  );
  try {
    const dir = join(root, "migrations");
    const revision = join(dir, "20261204120000_create");
    await mkdir(revision, { recursive: true });
    await writeFile(
      join(revision, "migration.sql"),
      "CREATE TABLE orders(id INT);\n",
    );
    const lock = join(dir, "migration_lock.toml");
    await writeFile(lock, '# generated\nprovider = "mysql"\n');
    let targets = [];
    const report = await discoverFramework(
      root,
      "prisma",
      "mariadb",
      "11.4.5",
      "migrations",
      (v) => {
        targets = v;
      },
    );
    assert.equal(report.prismaLock.provider, "mysql");
    assert.equal(
      targets[0].relativePath,
      "migrations/20261204120000_create/migration.sql",
    );
    assert.equal(targets[0].line, 1);
    const result = projectProductResult("es-AR", "frameworkDiscover", report);
    assert.deepEqual(result.tables.find((t) => t.sourceLinked).sourceIndexes, [
      0,
    ]);
    await assert.rejects(
      discoverFramework(root, "prisma", "postgresql", "16.16", "migrations"),
      /PRISMA_PROVIDER_MISMATCH/,
    );
    await writeFile(lock, 'provider = "mysql"\nprovider = "sqlite"\n');
    await assert.rejects(
      discoverFramework(root, "prisma", "mysql", "8.4.4", "migrations"),
      /PRISMA_LOCK_INVALID/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("SQL Server native discovery recognizes Prisma provider and separates Goose phases", async () => {
  const { discoverFramework } = await import(
    "../dist/packages/adapters/src/framework-discovery.js"
  );
  const { saveNewReviewedConfiguration } = await import(
    "../dist/packages/adapters/src/engine-config-publication.js"
  );
  const { reviewFrameworkPhases } = await import(
    "../dist/packages/adapters/src/framework-phase-review.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-tsql-discovery-")),
  );
  try {
    await mkdir(join(root, "prisma", "20261204120000_init"), {
      recursive: true,
    });
    await writeFile(
      join(root, "prisma", "migration_lock.toml"),
      'provider = "sqlserver"\n',
    );
    await writeFile(
      join(root, "prisma", "20261204120000_init", "migration.sql"),
      "CREATE TABLE dbo.private_canary(id INT);",
    );
    const discovered = await discoverFramework(
      root,
      "prisma",
      "sqlserver",
      "16.0.1000.6",
      "prisma",
    );
    assert.equal(discovered.prismaLock.provider, "sqlserver");
    assert.equal(discovered.phaseSelection.engine, "sqlserver");
    await saveNewReviewedConfiguration(
      root,
      "framework-phases.json",
      discovered.phaseSelection,
    );
    assert.equal(
      (await reviewFrameworkPhases(root, "framework-phases.json")).sourceBound,
      true,
    );
    await mkdir(join(root, "goose"));
    await writeFile(
      join(root, "goose", "001_init.sql"),
      "-- +goose Up\r\nCREATE TABLE dbo.private_canary(id INT);\r\n-- +goose Down\r\nDROP TABLE dbo.private_canary;\r\n",
    );
    const goose = await discoverFramework(
      root,
      "goose",
      "sqlserver",
      "16.0.1000.6",
      "goose",
    );
    assert.equal(goose.migrations[0].downReview.spans[0].line, 4);
    assert.equal(goose.executable, false);
    await writeFile(
      join(root, "goose", "001_init.sql"),
      "-- +goose Up\nCREATE TABLE dbo.t(id INT);\nGO\nCREATE TABLE dbo.u(id INT);\n-- +goose Down\nDROP TABLE dbo.t;",
    );
    await assert.rejects(
      discoverFramework(root, "goose", "sqlserver", "16.0.1000.6", "goose"),
      /UNSUPPORTED_GOOSE_SECTION/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Prisma phase publication binds provider lock bytes and absence across later reviews", async () => {
  const { discoverFramework } = await import(
    "../dist/packages/adapters/src/framework-discovery.js"
  );
  const { reviewFrameworkPhases, previewFrameworkPhaseSelection } =
    await import("../dist/packages/adapters/src/framework-phase-review.js");
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-prisma-bound-")),
  );
  try {
    const dir = join(root, "migrations"),
      revision = join(dir, "20261205000000_init");
    await mkdir(revision, { recursive: true });
    await writeFile(
      join(revision, "migration.sql"),
      "CREATE TABLE orders(id INT);",
    );
    const lock = join(dir, "migration_lock.toml"),
      selection = join(root, "phases.json");
    const discover = () =>
      discoverFramework(root, "prisma", "postgresql", "16.16", "migrations");
    const absent = await discover();
    assert.equal(absent.phaseSelection.schemaVersion, 3);
    assert.equal(absent.phaseSelection.prismaLockSha256, null);
    await writeFile(selection, JSON.stringify(absent.phaseSelection));
    assert.equal(
      (await reviewFrameworkPhases(root, "phases.json")).prismaLockBound,
      true,
    );
    await writeFile(lock, 'provider = "postgresql"\n');
    await assert.rejects(
      reviewFrameworkPhases(root, "phases.json"),
      /PRISMA_LOCK_CHANGED/,
    );
    const observed = await discover();
    await writeFile(selection, JSON.stringify(observed.phaseSelection));
    const report = await reviewFrameworkPhases(root, "phases.json");
    assert.equal(report.prismaLock.sha256, observed.prismaLock.sha256);
    assert.equal(
      (await previewFrameworkPhaseSelection(root, "phases.json")).manifest
        .prismaLockSha256,
      observed.prismaLock.sha256,
    );
    for (const locale of ["en", "es-AR", "pt-BR"])
      assert.ok(
        projectProductResult(locale, "frameworkPhases", report).metrics.some(
          (row) => row.includes("postgresql"),
        ),
      );
    await writeFile(lock, '# changed bytes\nprovider = "postgresql"\n');
    await assert.rejects(
      reviewFrameworkPhases(root, "phases.json"),
      /PRISMA_LOCK_CHANGED/,
    );
    await writeFile(lock, 'provider = "mysql"\n');
    await assert.rejects(
      reviewFrameworkPhases(root, "phases.json"),
      /PRISMA_PROVIDER_MISMATCH/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("native discovery CLI publishes only the approved workspace, inventory and exact source bytes", async () => {
  const { readFile } = await import("node:fs/promises");
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-discovery-publish-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const source = join(root, "migrations", "V1__init.sql");
    await writeFile(source, "CREATE TABLE t(id INT);");
    const args = [root, "flyway", "postgresql", "16.16", "migrations"];
    const preview = async () =>
      JSON.parse(
        (await dispatch(["framework-discovery-preview", ...args])).stdout,
      );
    const publish = (token) =>
      dispatch(["framework-discovery-publish", ...args, token]);
    const first = await preview();
    await writeFile(source, "CREATE TABLE t(id BIGINT);");
    assert.equal(
      (await publish(first.approvalSha256)).stderr,
      "FRAMEWORK_DISCOVERY_BLOCKED\n",
    );
    const second = await preview();
    assert.notEqual(second.approvalSha256, first.approvalSha256);
    assert.equal((await publish(second.approvalSha256)).code, 0);
    const original = await readFile(join(root, "framework-phases.json"));
    assert.equal((await publish(second.approvalSha256)).code, 4);
    assert.deepEqual(
      await readFile(join(root, "framework-phases.json")),
      original,
    );
    const reviewed = await dispatch([
      "framework-phase-review",
      root,
      "framework-phases.json",
    ]);
    assert.equal(JSON.parse(reviewed.stdout).sourceBound, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Goose source navigation retains native directive offsets including CRLF and indentation", async () => {
  const { parseGooseDialectSections } = await import(
    "../dist/packages/core/src/goose-native.js"
  );
  const sql =
    "\r\n  -- +goose Up  \r\nCREATE TABLE t(id INT);\r\n\t-- +goose Down \r\nDROP TABLE t;\r\n";
  const sections = parseGooseDialectSections(sql, "postgresql");
  assert.equal(sections.up.start, sql.indexOf("\r\nCREATE"));
  assert.equal(sections.down.start, sql.indexOf("\r\nDROP"));
  assert.equal(
    sections.down.text,
    sql.slice(sections.down.start),
  );
  const { discoverFramework } = await import(
    "../dist/packages/adapters/src/framework-discovery.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-goose-offset-")),
  );
  try {
    await mkdir(join(root, "sql"));
    await writeFile(join(root, "sql", "001_t.sql"), sql);
    const result = await discoverFramework(
      root,
      "goose",
      "postgresql",
      "16.16",
      "sql",
    );
    assert.equal(result.migrations[0].upReview.spans[0].line, 3);
    assert.equal(result.migrations[0].downReview.spans[0].line, 5);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
