const assert = require("node:assert/strict");
const fs = require("node:fs");
const { join } = require("node:path");
const { createHash } = require("node:crypto");

// Exercise installed code against a synthetic workspace, without starting servers.
exports.runV1Smoke = async function ({ workspace, installed, dispatch, render, projectProductResult, exportProductResult }) {
  const root = join(workspace, "v1-synthetic");
  fs.mkdirSync(root);
  const marker = "persistivo_v1_private_canary";
  const write = (name, value) => fs.writeFileSync(join(root, name),
    typeof value === "string" ? value : JSON.stringify(value), { flag: "wx" });
  const sha = (value) => createHash("sha256").update(value).digest("hex");
  const run = async (args, code) => {
    const result = await dispatch(args);
    assert.equal(result.stderr, "", args[0]);
    if (code !== undefined) assert.equal(result.code, code, args[0]);
    return JSON.parse(result.stdout);
  };
  const profiles = [["postgresql","16.16"],["mysql","8.4.4"],["mariadb","11.4.5"],
    ["sqlite","3.49.1"],["sqlserver","16.0.1000.6"],["mongodb","8.0.1"]];
  for (const [engine, version] of profiles)
    assert.equal((await run(["engine-capabilities", engine, version])).family, engine);
  const projection = (action, report, sources = []) => {
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const result = projectProductResult(locale, action, report);
      assert.ok(result.tables.length > 0, action);
      assert.ok(!render(locale, { kind: "product", result }, "a".repeat(32),
        { sources: sources.map(Boolean) }).includes(marker));
      assert.ok(!exportProductResult(result, locale, "json").content.includes(marker));
    }
  };
  for (const [engine, version] of profiles) {
    for (const variant of ["safe", "regressed"]) {
      const args = [root, engine, version, variant];
      const preview = await run(["demo-preview", ...args], 3);
      const receipt = await run(["demo-publish", ...args, preview.approvalSha256], 0);
      projection("onboarding", receipt);
      assert.equal((await run(["demo-verify", ...args], 3)).verified, true);
      const folder = join(root, receipt.directory);
      const selection = await run(["project-selected", folder], 3);
      assert.equal(selection.engine, engine);
      const review = await run(["project-selected-review", folder, selection.sha256], 3);
      assert.equal(review.executable, false);
      assert.equal(review.engine, engine);
      assert.equal((await dispatch(["demo-publish", ...args, preview.approvalSha256])).code, 4);
    }
  }
  const up = "CREATE TABLE " + marker + "(id int);";
  const down = "DROP TABLE " + marker + ";";
  write("001_init.up.sql", up);
  write("001_init.down.sql", down);
  write("phases.json", { schemaVersion: 1, kind: "framework-phase-selection",
    framework: "go-migrate", engine: "postgresql", version: "16.16",
    entries: [{ id: "1", up: "001_init.up.sql", down: "001_init.down.sql",
      dependsOn: [], nativeCombined: false }] });
  const { reviewFrameworkPhases } = await installed("adapters/src/framework-phase-review.js");
  const { readFindingSource } = await installed("adapters/src/finding-source.js");
  let targets;
  const phases = await reviewFrameworkPhases(root, "phases.json", undefined, value => { targets = value; });
  assert.deepEqual(await run(["framework-phase-review", root, "phases.json"]), phases);
  assert.equal(phases.rollbackVerified, false);
  assert.equal(phases.migrations[0].rollback, "declared");
  const target = targets.find(t => t.relativePath === "001_init.down.sql");
  assert.ok(target);
  assert.ok((await readFindingSource(root, target)).text.includes(marker));
  projection("frameworkPhases", phases, targets);
  fs.mkdirSync(join(root, "prisma", "20261205000000_init"), { recursive: true });
  write("prisma/20261205000000_init/migration.sql", up);
  write("prisma/migration_lock.toml", 'provider = "postgresql"\n');
  const discoveryArgs = [root, "prisma", "postgresql", "16.16", "prisma"];
  const discoveryPreview = await run(["framework-discovery-preview", ...discoveryArgs], 4);
  const discovered = discoveryPreview.report;
  assert.equal(discovered.phaseSelection.schemaVersion, 3);
  await run(["framework-discovery-publish", ...discoveryArgs, discoveryPreview.approvalSha256], 0);
  const bound = await run(["framework-phase-review", root, "framework-phases.json"]);
  assert.equal(bound.prismaLockBound, true);
  assert.equal(bound.prismaLock.sha256, discovered.prismaLock.sha256);
  projection("frameworkPhases", bound);
  fs.appendFileSync(join(root, "prisma", "migration_lock.toml"), "# changed\n");
  assert.equal((await dispatch(["framework-phase-review", root, "framework-phases.json"])).stderr, "FRAMEWORK_PHASE_BLOCKED\n");
  write("tsql.sql", "CREATE TABLE dbo." + marker + "(id INT); INSERT INTO dbo." + marker + "(id) VALUES (1); SELECT id FROM dbo." + marker + " WHERE id=1;");
  const tsql = await run(["sqlserver-batches", root, "tsql.sql"], 4);
  assert.equal(tsql.batches[0].statements[1].dml.rows, 1);
  assert.equal(tsql.batches[0].statements[2].dml.predicate, "equality");
  assert.ok(tsql.dependencies.edges.some(edge => edge.operation === "read"));
  projection("sqlServerBatches", tsql);
  // Separate synthetic workspaces keep the create-only publication tests isolated.
  const nativeRoot = join(root, "native-revision");
  fs.mkdirSync(nativeRoot);
  const nativeWrite = (file, value) => fs.writeFileSync(join(nativeRoot, file),
    typeof value === "string" ? value : JSON.stringify(value), { flag: "wx" });
  nativeWrite("up.sql", "CREATE TABLE dbo." + marker + "(id INT);");
  nativeWrite("down.sql", "DROP TABLE dbo." + marker + ";");
  nativeWrite("draft.json", { schemaVersion: 1, kind: "native-revision-phase-selection",
    framework: "alembic", engine: "sqlserver", version: "16.0.1000.6",
    revisions: [{ revision: "initial", down_revision: null, depends_on: [],
      path: "up.sql", down: "down.sql" }] });
  const revisionPreview = await run(["framework-manifest-preview", nativeRoot, "draft.json"], 4);
  assert.equal(revisionPreview.outputFile, "framework-phases.json");
  await run(["framework-manifest-publish", nativeRoot, "draft.json", revisionPreview.approvalSha256], 0);
  const nativePhases = await run(["framework-phase-review", nativeRoot, "framework-phases.json"], 4);
  assert.equal(nativePhases.sourceBound, true);
  assert.equal(nativePhases.migrations[0].rollback, "declared");
  projection("frameworkPhases", nativePhases);
  assert.equal((await dispatch(["framework-manifest-publish", nativeRoot, "draft.json", revisionPreview.approvalSha256])).code, 4);
  const liquibaseRoot = join(root, "liquibase-tsql");
  fs.mkdirSync(liquibaseRoot);
  fs.writeFileSync(join(liquibaseRoot, "up.sql"), "CREATE TABLE dbo." + marker + "(id INT);");
  fs.writeFileSync(join(liquibaseRoot, "changes.xml"),
    '<databaseChangeLog><changeSet id="001" author="owner"><sqlFile path="up.sql" relativeToChangelogFile="true"/></changeSet></databaseChangeLog>');
  const liquibaseArgs = [liquibaseRoot, "changes.xml", "16.0.1000.6", "sqlserver"];
  const liquibasePreview = await run(["liquibase-manifest-preview", ...liquibaseArgs], 4);
  assert.equal(liquibasePreview.outputFile, "framework-phases.json");
  await run(["liquibase-manifest-publish", ...liquibaseArgs, liquibasePreview.approvalSha256], 0);
  const liquibase = await run(["framework-phase-review", liquibaseRoot, "framework-phases.json"], 4);
  assert.equal(liquibase.migrations[0].rollback, "unknown");
  projection("frameworkPhases", liquibase);
  const rollbackRoot = join(root, "liquibase-rollback");
  fs.mkdirSync(rollbackRoot);
  fs.writeFileSync(join(rollbackRoot, "up.sql"), up);
  fs.writeFileSync(join(rollbackRoot, "down.sql"), down);
  fs.writeFileSync(join(rollbackRoot, "changes.xml"),
    '<databaseChangeLog><changeSet id="001" author="owner"><sqlFile path="up.sql" relativeToChangelogFile="true"/><rollback><sqlFile path="down.sql" relativeToChangelogFile="true"/></rollback></changeSet></databaseChangeLog>');
  const rollbackArgs = [rollbackRoot, "changes.xml", "16.16", "postgresql"];
  const rollbackPreview = await run(["liquibase-manifest-preview", ...rollbackArgs], 4);
  await run(["liquibase-manifest-publish", ...rollbackArgs, rollbackPreview.approvalSha256], 0);
  const rollback = await run(["framework-phase-review", rollbackRoot, "framework-phases.json"], 4);
  assert.equal(rollback.migrations[0].rollback, "declared");
  assert.equal(rollback.rollbackVerified, false);
  projection("frameworkPhases", rollback);

  const { normalizeM9SqlServer } = await installed("adapters/src/m9-source-normalize.js");
  const sqlProfile = { engine: "sqlserver", version: "16.0.1000.6", database: "fixture", scope: "dbo" };
  const sqlRaw = { version: sqlProfile.version, tables: [{ name: marker }],
    columns: [{ tableName: marker, name: "value", max_length: 16 }],
    indexes: [], constraints: [], foreignKeys: [] };
  const sqlBefore = normalizeM9SqlServer(sqlRaw, sqlProfile, true);
  const sqlAfter = normalizeM9SqlServer({ ...sqlRaw,
    columns: [{ ...sqlRaw.columns[0], max_length: 8 }] }, sqlProfile, true);
  write("sql-before.json", sqlBefore);
  write("sql-after.json", sqlAfter);
  const sqlDrift = await run(["sqlserver-metadata-compare", root, "sql-before.json", "sql-after.json"], 4);
  assert.equal(sqlDrift.componentChanges[0].component, "column");
  assert.equal(sqlDrift.componentChanges[0].kind, "DECLARED_CHANGED");
  projection("sqlServerMetadataCompare", sqlDrift);

  const { analyzeMongoDocuments } = await installed("adapters/src/mongo-document-analysis.js");
  const mongoRaw = { version: "8.0.1", collections: [{ name: marker, options: {},
    indexes: [{ name: "idx", key: { "$**": 1 } }] }] };
  const mongoScope = sha("synthetic-mongo-scope");
  const mongoBefore = analyzeMongoDocuments(mongoRaw, mongoScope);
  const mongoAfter = analyzeMongoDocuments({ ...mongoRaw, collections: [{
    ...mongoRaw.collections[0], indexes: [{ ...mongoRaw.collections[0].indexes[0], hidden: true }]
  }] }, mongoScope);
  write("mongo-before.json", mongoBefore);
  write("mongo-after.json", mongoAfter);
  const mongoDrift = await run(["mongodb-metadata-compare", root, "mongo-before.json", "mongo-after.json"], 4);
  assert.ok(mongoDrift.findings.some(f => f.code === "INDEX_HIDDEN_REVIEW"));
  assert.equal(mongoDrift.dependencies[0].status, "unknown-field");
  projection("mongoMetadataCompare", mongoDrift);

  write("V1__sample.sql", down);
  write("manifest.json", { schemaVersion: 1, kind: "framework-sql-export",
    framework: "flyway", engine: "postgresql", version: "16.16",
    entries: [{ id: "1", path: "V1__sample.sql", sha256: sha(down), dependsOn: [] }] });
  const exchange = await run(["exchange-scoped-export", root, "manifest.json", "probato-pr"], 4);
  assert.equal(exchange.payload.evidence.executable, false);
  assert.ok(!JSON.stringify(exchange).includes(marker));
  const native = await run(["exchange-vinculivo", root, "manifest.json"]);
  assert.equal(native.schema, "vinculivo-evidence-v1");
  assert.ok(!JSON.stringify(native).includes(marker));
  const sarif = await run(["exchange-probato-sarif", root, "manifest.json", "--include-source-paths"]);
  assert.equal(sarif.version, "2.1.0");
  assert.ok(!JSON.stringify(sarif).includes(marker));
  write("sqlserver.json", { schemaVersion: 1, kind: "sqlserver-synthetic-plan",
    version: "16.0.1000.6", seed: 42, rows: 12, variant: "safe", license: "developer-nonproduction" });
  write("mongo.json", { schemaVersion: 1, kind: "mongodb-synthetic-plan",
    version: "8.0.1", seed: 42, rows: 12, variant: "safe" });
  for (const [command, filename, action] of [
    ["sqlserver-fixture-plan", "sqlserver.json", "sqlServerFixturePlan"],
    ["mongodb-fixture-plan", "mongo.json", "mongoFixturePlan"],
  ]) {
    const report = await run([command, root, filename], 4);
    assert.equal(report.executable, false);
    projection(action, report);
  }
  write("draft.json", { schemaVersion: 1, kind: "persistivo-organization-policy-draft",
    maxCritical: 0, maxHigh: 0, maxDrift: 0, requireComplete: true });
  const policy = await run(["enterprise-policy-preview", root, "draft.json"], 3);
  await run(["enterprise-policy-publish", root, "draft.json", policy.approvalSha256], 0);
  const original = fs.readFileSync(join(root, "organization-policy.json"));
  assert.equal((await dispatch(["enterprise-policy-publish", root, "draft.json", policy.approvalSha256])).code, 4);
  assert.deepEqual(fs.readFileSync(join(root, "organization-policy.json")), original);
  write("portfolio.json", { schemaVersion: 1, kind: "persistivo-enterprise-portfolio",
    snapshots: [{ schemaVersion: 1, kind: "persistivo-enterprise-snapshot",
      projectSha256: sha("synthetic-project"), scopeSha256: sha("synthetic-scope"),
      engine: "mongodb", version: "8.0.1", environment: "development",
      capturedAt: "2026-12-04T00:00:00.000Z", coverage: "partial",
      objects: [{ identitySha256: sha("object"), definitionSha256: sha("definition"),
        dependencies: [sha("unresolved-dependency")] }], findings: [] }] });
  const gate = await run(["enterprise-gate", root, "portfolio.json", "organization-policy.json"], 1);
  assert.equal(gate.publicationAuthorized, false);
  const enterprise = await run(["enterprise-review", root, "portfolio.json", "organization-policy.json"]);
  assert.equal(enterprise.verdict, "BLOCKED");
  assert.deepEqual(enterprise.health[0].observations[0].unresolvedDependencyEdges, [{
    objectSha256: sha("object"), dependencySha256: sha("unresolved-dependency")
  }]);
  projection("enterpriseReview", enterprise);
  const { createMcpHandler } = await installed("cli/src/mcp.js");
  const handler = createMcpHandler(root);
  const request = (method, params, id) => handler({ jsonrpc: "2.0", id, method, params });
  await request("initialize", { protocolVersion: "2025-03-26" }, 1);
  await handler({ jsonrpc: "2.0", method: "notifications/initialized", params: { unexpected: true } });
  assert.equal((await request("tools/list", {}, 4)).error.code, -32002);
  await handler({ jsonrpc: "2.0", method: "notifications/initialized" });
  const result = await request("tools/call", { name: "persistivo_enterprise_review",
    arguments: { portfolio: "portfolio.json", policy: "organization-policy.json" } }, 2);
  assert.equal(result.result.isError, false);
  assert.equal(JSON.parse(result.result.content[0].text).verdict, "BLOCKED");
  assert.equal((await request("tools/call", { name: "execute", arguments: {} }, 3)).result.isError, true);
  assert.equal(fs.readFileSync(join(root, "001_init.up.sql"), "utf8"), up);
  assert.equal(fs.readFileSync(join(root, "001_init.down.sql"), "utf8"), down);
  return { offlineEngineProfiles: profiles.length, frameworkPhases: "PASS",
    nativeExchange: "PASS", m9Plans: "PASS", enterprise: "PASS", mcpContract: "PASS",
    syntheticDemos: "PASS", selectedProjects: "PASS", policyPublication: "PASS",
    nativeRevisionPhases: "PASS", m9CatalogDrift: "PASS",
    enterpriseDependencyObservations: "PASS" };
};
