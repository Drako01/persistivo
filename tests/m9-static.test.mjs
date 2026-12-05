import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { splitSqlServerBatches } from "../dist/packages/core/src/sqlserver-batches.js";
import { compareMongoMetadata } from "../dist/packages/core/src/mongodb-metadata.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";

test("T-SQL batch separators respect strings, bracket identifiers and nested comments", () => {
  const source =
    "SELECT 'a\nGO\nb', [x]]y];\n/* outer /* inner */\nGO\n*/\nGO -- next\nSELECT 2;";
  const batches = splitSqlServerBatches(source);
  assert.equal(batches.length, 2);
  assert.match(source.slice(batches[0].start, batches[0].end), /inner/);
  assert.equal(source.slice(batches[1].start), "SELECT 2;");
  for (const bad of [
    "GO 2\n",
    ":r file.sql",
    "SELECT 'open",
    "/* unclosed",
    "SELECT [open",
  ])
    assert.throws(() => splitSqlServerBatches(bad));
});

const d = (c) => c.repeat(64);
const collection = {
  identitySha256: d("a"),
  validatorSha256: null,
  optionsSha256: d("b"),
  indexes: [],
};
const snapshot = {
  schemaVersion: 1,
  kind: "mongodb-metadata-projection",
  version: "8.0.0",
  scopeSha256: d("c"),
  coverage: "declared-complete",
  collections: [collection],
};

test("MongoDB projection distinguishes partial absence and exact scope", () => {
  assert.equal(
    compareMongoMetadata(snapshot, { ...snapshot, collections: [] }).changes[0]
      .kind,
    "DECLARED_REMOVED",
  );
  assert.equal(
    compareMongoMetadata(snapshot, {
      ...snapshot,
      coverage: "partial",
      collections: [],
    }).changes[0].kind,
    "UNKNOWN",
  );
  assert.deepEqual(
    compareMongoMetadata(snapshot, {
      ...snapshot,
      collections: [{ ...collection, validatorSha256: d("d") }],
    }).changes[0].components,
    ["VALIDATOR"],
  );
  assert.throws(() =>
    compareMongoMetadata(snapshot, { ...snapshot, scopeSha256: d("e") }),
  );
  assert.throws(() =>
    compareMongoMetadata(snapshot, {
      ...snapshot,
      collections: [collection, collection],
    }),
  );
  assert.throws(() =>
    compareMongoMetadata(snapshot, { ...snapshot, credentials: "secret" }),
  );
});

test("M9 CLI is local, read-only and fails closed on invalid input", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-m9-")));
  try {
    await writeFile(
      join(root, "migration.sql"),
      "SELECT 'secret-canary';\nGO\nSELECT 2;",
    );
    await writeFile(join(root, "before.json"), JSON.stringify(snapshot));
    await writeFile(
      join(root, "after.json"),
      JSON.stringify({ ...snapshot, collections: [] }),
    );
    const sql = await dispatch(["sqlserver-batches", root, "migration.sql"]);
    assert.equal(sql.code, 4);
    assert.equal(sql.stderr, "");
    assert.equal(JSON.parse(sql.stdout).batches.length, 2);
    assert.doesNotMatch(sql.stdout, /secret-canary/);
    const mongo = await dispatch([
      "mongodb-metadata-compare",
      root,
      "before.json",
      "after.json",
    ]);
    assert.equal(mongo.code, 4);
    assert.equal(mongo.stderr, "");
    assert.equal(JSON.parse(mongo.stdout).executable, false);
    assert.equal(
      (await dispatch(["mongodb-metadata-compare", root, "before.json"])).code,
      2,
    );
    assert.equal(
      (await dispatch(["sqlserver-batches", root, "../migration.sql"])).stdout,
      "",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("M9 review operations are integrated in all Control Center locales", async () => {
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const { render } = await import("../dist/packages/ui/src/panel.js");
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const html = render(locale, { kind: "idle" }, "a".repeat(32));
    assert.match(html, /data-action="sqlServerBatches"/);
    assert.match(html, /data-action="mongoMetadataCompare"/);
    const review = projectProductResult(locale, "sqlServerBatches", {
      kind: "sqlserver-batch-review",
      sourceSha256: d("a"),
      batches: [
        { ordinal: 1, firstLine: 2, sha256: d("b"), sql: "secret-canary" },
      ],
    });
    assert.equal(review.tables[0].rows[0][0], 1);
    assert.doesNotMatch(JSON.stringify(review), /secret-canary/);
    const mongo = projectProductResult(
      locale,
      "mongoMetadataCompare",
      compareMongoMetadata(snapshot, { ...snapshot, collections: [] }),
    );
    assert.equal(mongo.tables[0].rows[0][1], "DECLARED_REMOVED");
  }
});

test("T-SQL classification is conservative and never returns raw identifiers or values", async () => {
  const { inspectSqlServerStatic } = await import(
    "../dist/packages/core/src/sqlserver-static.js"
  );
  const results = inspectSqlServerStatic(
    "CREATE TABLE [private-name] (id INT PRIMARY KEY); DROP TABLE [private-name];\nGO\nEXEC sp_executesql N'SELECT 1';",
  );
  assert.equal(results[0].statements[0].kind, "create-table");
  assert.equal(results[0].statements[1].risk, "potentially-destructive");
  assert.equal(results[1].statements[0].kind, "unsupported");
  assert.doesNotMatch(JSON.stringify(results), /private-name|SELECT 1/);
  assert.throws(() => inspectSqlServerStatic("CREATE TABLE a (id INT;"));
});

test("bounded T-SQL column projection preserves type dimensions and omits identifiers", async () => {
  const { inspectSqlServerStatic } = await import(
    "../dist/packages/core/src/sqlserver-static.js"
  );
  const row = inspectSqlServerStatic(
    "CREATE TABLE [private-table] ([secret] DECIMAL(12,2) NOT NULL, [description] NVARCHAR(MAX) NULL, id INT PRIMARY KEY);",
  )[0].statements[0];
  assert.equal(row.semantic, "typed-column-projection");
  assert.deepEqual(
    row.columns.map((c) => [c.type, c.parameters, c.max, c.nullable]),
    [
      ["DECIMAL", [12, 2], false, "no"],
      ["NVARCHAR", [], true, "yes"],
      ["INT", [], false, "unspecified"],
    ],
  );
  assert.doesNotMatch(JSON.stringify(row), /private-table|secret|description/);
  assert.equal(
    inspectSqlServerStatic("CREATE TABLE a (id DECIMAL(2,9));")[0].statements[0]
      .semantic,
    "lexical-only",
  );
  assert.equal(
    inspectSqlServerStatic("ALTER TABLE dbo.a ADD b INT;")[0].statements[0]
      .risk,
    "schema-change",
  );
  assert.equal(
    inspectSqlServerStatic(
      "ALTER TABLE dbo.a ALTER COLUMN b VARCHAR(20) NOT NULL;",
    )[0].statements[0].columns[0].parameters[0],
    20,
  );
});

test("T-SQL typed index and composite foreign-key projections preserve source coordinates", async () => {
  const { inspectSqlServerStatic } = await import(
    "../dist/packages/core/src/sqlserver-static.js"
  );
  const sql =
    "-- header\r\nCREATE UNIQUE NONCLUSTERED INDEX private_idx ON dbo.t (id DESC, code ASC) INCLUDE (other) WITH (ONLINE=ON);\r\nGO\r\n  ALTER TABLE dbo.child ADD CONSTRAINT private_fk FOREIGN KEY (a,b) REFERENCES dbo.parent (a,b) ON DELETE CASCADE ON UPDATE NO ACTION;";
  const [first, second] = inspectSqlServerStatic(sql);
  assert.deepEqual(first.statements[0].index, {
    unique: true,
    clustering: "nonclustered",
    keys: ["DESC", "ASC"],
    included: 1,
    online: "on",
  });
  assert.equal(first.statements[0].line, 2);
  assert.equal(second.statements[0].line, 4);
  assert.equal(second.statements[0].column, 3);
  assert.deepEqual(second.statements[0].tableConstraints, [
    {
      kind: "foreign-key",
      columns: 2,
      referencedColumns: 2,
      onDelete: "CASCADE",
      onUpdate: "NO ACTION",
    },
  ]);
  assert.doesNotMatch(
    JSON.stringify([first, second]),
    /private_idx|private_fk/,
  );
  assert.equal(
    inspectSqlServerStatic("CREATE INDEX i ON dbo.t (a) WHERE a=1;")[0]
      .statements[0].index,
    null,
  );
  assert.equal(
    inspectSqlServerStatic(
      "ALTER TABLE dbo.t ADD FOREIGN KEY(a,b) REFERENCES dbo.p(a);",
    )[0].statements[0].tableConstraints.length,
    0,
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-tsql-spans-")),
  );
  try {
    await writeFile(join(root, "migration.sql"), sql);
    const { reviewSqlServerBatches } = await import(
      "../dist/packages/adapters/src/m9-static.js"
    );
    let targets;
    const report = await reviewSqlServerBatches(
      root,
      "migration.sql",
      (value) => {
        targets = value;
      },
    );
    assert.equal(targets[1].line, 4);
    assert.equal(targets[1].column, 3);
    const { projectProductResult } = await import(
      "../dist/packages/ui/src/product-result.js"
    );
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const view = projectProductResult(locale, "sqlServerBatches", report);
      assert.deepEqual(
        view.tables.find((t) => t.sourceLinked).sourceIndexes,
        [0, 1],
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("T-SQL typed declarations reject trailing tokens and repeated index columns", async () => {
  const { inspectSqlServerStatic } = await import(
    "../dist/packages/core/src/sqlserver-static.js"
  );
  const statement = (sql) => inspectSqlServerStatic(sql)[0].statements[0];
  for (const sql of [
    "CREATE TABLE dbo.t (id INT NOT NULL NULL);",
    "CREATE TABLE dbo.t (id INT nonsense);",
    "CREATE TABLE dbo.t (id DECIMAL(12,));",
    "CREATE TABLE dbo.t (id INT DEFAULT);",
    "CREATE TABLE dbo.t (id INT IDENTITY(1,));",
    "CREATE INDEX i ON dbo.t (a,a);",
    "CREATE INDEX i ON dbo.t (a) INCLUDE (a);",
  ])
    assert.equal(statement(sql).semantic, "lexical-only", sql);
  const row = statement(
    "ALTER TABLE dbo.t ADD [private] INT CONSTRAINT c DEFAULT (0) NOT NULL;",
  );
  assert.equal(row.semantic, "typed-column-projection");
  assert.deepEqual(row.columns, [
    {
      type: "INT",
      parameters: [],
      max: false,
      nullable: "no",
      constraints: ["DEFAULT"],
    },
  ]);
  assert.doesNotMatch(JSON.stringify(row), /private/);
  const batches = inspectSqlServerStatic(
    "CREATE TABLE dbo.t (id INT);\rGO\r  ALTER TABLE dbo.t ADD b INT;",
  );
  assert.equal(batches.length, 2);
  assert.equal(batches[1].statements[0].line, 3);
  assert.equal(batches[1].statements[0].column, 3);
});

test("T-SQL literal-only data projections retain cardinalities and predicates without exposing values", async () => {
  const { inspectSqlServerStatic } = await import(
    "../dist/packages/core/src/sqlserver-static.js"
  );
  const source =
    "CREATE TABLE dbo.private_canary(id INT); INSERT INTO dbo.private_canary(id,amount) VALUES (1,12.30),(2,NULL); UPDATE dbo.private_canary SET amount=-2.50 WHERE id=1; DELETE FROM dbo.private_canary WHERE id IS NOT NULL; SELECT id FROM dbo.private_canary WHERE amount IS NULL;";
  const refs = [];
  const rows = inspectSqlServerStatic(source, (r) => refs.push(r))[0]
    .statements;
  assert.deepEqual(rows[1].dml, {
    operation: "insert",
    columns: 2,
    rows: 2,
    predicate: "none",
    valueKinds: ["decimal", "integer", "null"],
  });
  assert.deepEqual(rows[2].dml, {
    operation: "update",
    columns: 1,
    rows: null,
    predicate: "equality",
    valueKinds: ["decimal", "integer"],
  });
  assert.equal(rows[3].dml.predicate, "is-not-null");
  assert.equal(rows[4].dml.predicate, "is-null");
  assert.equal(rows[4].semantic, "typed-dml-projection");
  assert.equal(refs.at(-1).operation, "read");
  assert.doesNotMatch(JSON.stringify(rows), /private_canary|12\.30|-2\.50/);
  const { inspectSqlServerFrameworkPhase } = await import(
    "../dist/packages/adapters/src/sqlserver-framework-phase.js"
  );
  const phase = inspectSqlServerFrameworkPhase(source, 1);
  assert.equal(phase.status, "partial");
  assert.equal(phase.refs.at(-1).role, "reads");
  for (const sql of [
    "INSERT INTO dbo.t(a,b) VALUES(1);",
    "INSERT INTO dbo.t(a) VALUES(1),;",
    "INSERT INTO dbo.t(a) SELECT a FROM dbo.u;",
    "UPDATE dbo.t SET a=1,a=2;",
    "UPDATE dbo.t SET a=a+1;",
    "DELETE FROM dbo.t WHERE a=1 OR b=2;",
    "SELECT a INTO dbo.u FROM dbo.t;",
    "SELECT a FROM dbo.t JOIN dbo.u ON t.a=u.a;",
    "SELECT a FROM t;",
  ])
    assert.equal(inspectSqlServerStatic(sql)[0].statements[0].dml, null, sql);
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-tsql-data-")),
  );
  try {
    await writeFile(join(root, "migration.sql"), source);
    const response = await dispatch([
      "sqlserver-batches",
      root,
      "migration.sql",
    ]);
    assert.equal(response.stderr, "");
    const report = JSON.parse(response.stdout);
    assert.equal(report.executable, false);
    assert.ok(report.dependencies.edges.some((e) => e.operation === "read"));
    const { projectProductResult } = await import(
      "../dist/packages/ui/src/product-result.js"
    );
    for (const locale of ["en", "es-AR", "pt-BR"])
      assert.ok(
        projectProductResult(locale, "sqlServerBatches", report).tables.some(
          (t) => t.rows.some((r) => r.includes("is-not-null")),
        ),
      );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("T-SQL typed review rejects ambiguous identifiers and contradictory declarations", async () => {
  const { inspectSqlServerStatic } = await import(
    "../dist/packages/core/src/sqlserver-static.js"
  );
  const statement = (sql) => inspectSqlServerStatic(sql)[0].statements[0];
  for (const sql of [
    "SELECT DISTINCT FROM dbo.t;",
    "SELECT NULL FROM dbo.t;",
    "UPDATE dbo.t SET a=1,A=2;",
    "DELETE FROM dbo.t WHERE a=NULL;",
    "CREATE TABLE dbo.t (id INT, ID INT);",
    "CREATE TABLE dbo.t (id INT NULL PRIMARY KEY);",
    "CREATE TABLE dbo.t (a INT PRIMARY KEY, b INT PRIMARY KEY);",
    "CREATE INDEX i ON dbo.t (a,A);",
    "CREATE TABLE dbo.t (a INT, CHECK (a>0) (a<10));",
  ])
    assert.equal(statement(sql).semantic, "lexical-only", sql);
  assert.equal(
    statement("SELECT [DISTINCT] FROM dbo.t;").semantic,
    "typed-dml-projection",
  );
  assert.equal(statement("SAVE TRAN SELECT;").transaction, "unknown");
});


test("M9 review cannot read a replacement workspace selected during a host prompt", async () => {
  const { mkdir, rename } = await import("node:fs/promises");
  const { rootGuard } = await import(
    "../dist/packages/adapters/src/runtime-journal-store.js"
  );
  const {
    reviewSqlServerBatches,
    reviewMongoMetadata,
    reviewSqlServerCatalogs,
  } = await import("../dist/packages/adapters/src/m9-static.js");
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m9-review-root-")),
  );
  const root = join(parent, "workspace");
  try {
    await mkdir(root);
    const binding = await rootGuard(root);
    await rename(root, join(parent, "original"));
    await mkdir(root);
    await writeFile(join(root, "migration.sql"), "SELECT id FROM dbo.t;");
    await assert.rejects(
      reviewSqlServerBatches(root, "migration.sql", undefined, binding),
    );
    await assert.rejects(
      reviewMongoMetadata(root, "before.json", "after.json", binding),
    );
    await assert.rejects(
      reviewSqlServerCatalogs(root, "before.json", "after.json", binding),
    );
    assert.equal(
      (await reviewSqlServerBatches(root, "migration.sql")).executable,
      false,
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
