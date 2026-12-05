import test from "node:test";
import assert from "node:assert/strict";
import {
  compareSqlServerCatalogs,
  parseSqlServerCatalog,
} from "../dist/packages/core/src/sqlserver-catalog.js";
const d = (c) => c.repeat(64);
const snapshot = {
  schemaVersion: 1,
  kind: "sqlserver-metadata-projection",
  version: "16.0.1000.6",
  scopeSha256: d("f"),
  coverage: "declared-complete",
  omissions: ["BUSINESS_ROWS", "RAW_NAMES"],
  objects: [
    { identitySha256: d("a"), definitionSha256: d("b"), dependencies: [] },
    {
      identitySha256: d("c"),
      definitionSha256: d("d"),
      dependencies: [d("a")],
    },
  ],
};
test("SQL Server catalog drift preserves scope and transitive dependency impact", () => {
  const modified = structuredClone(snapshot);
  modified.objects[0].definitionSha256 = d("e");
  const report = compareSqlServerCatalogs(snapshot, modified);
  assert.deepEqual(report.changes[0].components, ["DEFINITION"]);
  assert.deepEqual(report.impacted, [d("a"), d("c")]);
  assert.equal(report.executable, false);
  assert.equal(
    compareSqlServerCatalogs(snapshot, {
      ...snapshot,
      coverage: "partial",
      objects: [],
    }).changes[0].kind,
    "UNKNOWN",
  );
  assert.throws(() =>
    compareSqlServerCatalogs(snapshot, { ...snapshot, scopeSha256: d("e") }),
  );
  assert.throws(() =>
    parseSqlServerCatalog({
      ...snapshot,
      objects: [snapshot.objects[0], snapshot.objects[0]],
    }),
  );
});

test("SQL Server capture output is directly comparable through CLI", async () => {
  const { mkdtemp, realpath, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { dispatch } = await import("../dist/packages/cli/src/commands.js");
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-tsql-capture-drift-")),
  );
  try {
    await writeFile(join(root, "before.json"), JSON.stringify(snapshot));
    const next = structuredClone(snapshot);
    next.objects[0].definitionSha256 = d("e");
    await writeFile(
      join(root, "after.json"),
      JSON.stringify({
        kind: "m9-source-capture",
        engine: "sqlserver",
        snapshot: next,
      }),
    );
    const result = await dispatch([
      "sqlserver-metadata-compare",
      root,
      "before.json",
      "after.json",
    ]);
    assert.equal(result.stderr, "");
    assert.deepEqual(JSON.parse(result.stdout).impacted, [d("a"), d("c")]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("SQL Server declared constraint and index states flow to enterprise findings without names", async () => {
  const { normalizeM9SqlServer } = await import(
    "../dist/packages/adapters/src/m9-source-normalize.js"
  );
  const { projectEnterpriseCatalog } = await import(
    "../dist/packages/adapters/src/enterprise-snapshot.js"
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const profile = {
    engine: "sqlserver",
    version: "16.0.1000.6",
    database: "private_database",
    scope: "dbo",
  };
  const raw = {
    version: profile.version,
    tables: [{ name: "private_table" }],
    columns: [],
    indexes: [
      { tableName: "private_table", name: "private_idx", is_disabled: true },
    ],
    constraints: [
      {
        tableName: "private_table",
        name: "private_constraint",
        is_disabled: true,
        is_not_trusted: true,
      },
    ],
    foreignKeys: [],
  };
  const a = normalizeM9SqlServer(raw, profile, true);
  assert.deepEqual(a.objects[0].riskCodes, [
    "SQLSERVER_CONSTRAINT_DISABLED",
    "SQLSERVER_CONSTRAINT_UNTRUSTED",
    "SQLSERVER_INDEX_DISABLED",
  ]);
  const b = normalizeM9SqlServer(
    {
      ...raw,
      indexes: [{ ...raw.indexes[0], is_disabled: false }],
      constraints: [
        { ...raw.constraints[0], is_disabled: false, is_not_trusted: false },
      ],
    },
    profile,
    true,
  );
  const report = compareSqlServerCatalogs(a, b);
  assert.equal(
    report.riskChanges.filter((c) => c.change === "resolved").length,
    3,
  );
  assert.ok(report.changes[0].components.includes("RISK_METADATA"));
  const snapshot = projectEnterpriseCatalog(
    a,
    d("f"),
    "development",
    "2026-12-05T00:00:00.000Z",
  );
  assert.equal(
    snapshot.findings.filter((f) => f.severity === "high").length,
    3,
  );
  assert.doesNotMatch(JSON.stringify([a, b, report, snapshot]), /private_/);
  const legacy = structuredClone(a);
  delete legacy.objects[0].riskCodes;
  assert.ok(
    compareSqlServerCatalogs(legacy, a).riskChanges.every(
      (c) => c.change === "unknown",
    ),
  );
  assert.throws(
    () =>
      normalizeM9SqlServer(
        { ...raw, indexes: [{ ...raw.indexes[0], is_disabled: "false" }] },
        profile,
        true,
      ),
    /RISK_SHAPE/,
  );
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(
        locale,
        "sqlServerMetadataCompare",
        report,
      ).tables.some((t) =>
        t.rows.some((row) => row.includes("SQLSERVER_INDEX_DISABLED")),
      ),
    );
});

test("catalog absence follows missing-side coverage and unresolved references propagate", () => {
  const partial = {
    ...snapshot,
    coverage: "partial",
    objects: [
      ...snapshot.objects,
      {
        identitySha256: d("7"),
        definitionSha256: d("8"),
        dependencies: [d("9")],
      },
    ],
  };
  const report = compareSqlServerCatalogs(snapshot, partial);
  assert.equal(report.coverage, "partial");
  assert.equal(
    report.changes.find((c) => c.identitySha256 === d("7")).kind,
    "DECLARED_ADDED",
  );
  assert.deepEqual(report.unknownDependencies, [d("9")]);
  assert.ok(report.impacted.includes(d("7")));
  assert.equal(
    compareSqlServerCatalogs(partial, snapshot).changes.find(
      (c) => c.identitySha256 === d("7"),
    ).kind,
    "DECLARED_REMOVED",
  );
  assert.equal(
    compareSqlServerCatalogs(
      { ...snapshot, coverage: "partial" },
      partial,
    ).changes.find((c) => c.identitySha256 === d("7")).kind,
    "UNKNOWN",
  );
});
test("SQL Server full source envelopes cannot contradict the declared snapshot", async () => {
  const { mkdtemp, realpath, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { reviewSqlServerCatalogs } = await import(
    "../dist/packages/adapters/src/m9-static.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-tsql-envelope-")),
  );
  try {
    const projection = { ...snapshot, coverage: "partial" };
    const envelope = {
      kind: "m9-source-capture",
      engine: "sqlserver",
      version: projection.version,
      profileSha256: d("a"),
      snapshot: projection,
      readOnlyVerified: true,
      tls: "strict-exact-certificate-ip-pin",
      coverage: "partial",
      release: "INCONCLUSIVE",
      executable: false,
    };
    await writeFile(join(root, "before.json"), JSON.stringify(projection));
    await writeFile(join(root, "after.json"), JSON.stringify(envelope));
    assert.equal(
      (await reviewSqlServerCatalogs(root, "before.json", "after.json")).changes
        .length,
      0,
    );
    for (const patch of [
      { version: "16.0.1000.7" },
      { tls: "disabled" },
      { executable: true },
      { release: "PASS" },
      { snapshot },
    ]) {
      await writeFile(
        join(root, "after.json"),
        JSON.stringify({ ...envelope, ...patch }),
      );
      await assert.rejects(
        reviewSqlServerCatalogs(root, "before.json", "after.json"),
        /TSQL_CAPTURE_SCOPE/,
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("risk-only observations contribute to impact even when definition bytes are unchanged", () => {
  const a = structuredClone(snapshot),
    b = structuredClone(snapshot);
  a.objects[0].riskCodes = [];
  b.objects[0].riskCodes = ["SQLSERVER_INDEX_DISABLED"];
  const review = compareSqlServerCatalogs(a, b);
  assert.equal(review.riskChanges[0].change, "introduced");
  assert.deepEqual(review.impacted, [d("a"), d("c")]);
  const missing = { ...a, objects: [a.objects[1]] };
  assert.equal(
    compareSqlServerCatalogs(missing, b).riskChanges[0].change,
    "introduced",
  );
  assert.equal(
    compareSqlServerCatalogs({ ...missing, coverage: "partial" }, b)
      .riskChanges[0].change,
    "unknown",
  );
  assert.equal(
    compareSqlServerCatalogs(b, missing).riskChanges[0].change,
    "resolved",
  );
});


test("SQL Server native composite catalog members are redacted and compared independently", async () => {
  const { normalizeM9SqlServer } = await import(
    "../dist/packages/adapters/src/m9-source-normalize.js"
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const profile = {
    engine: "sqlserver",
    version: "16.0.1000.6",
    database: "secret_database",
    scope: "dbo",
  };
  const raw = {
    version: profile.version,
    tables: [{ name: "secret_table" }],
    columns: [
      { tableName: "secret_table", name: "secret_column", max_length: 16 },
    ],
    indexes: [
      {
        tableName: "secret_table",
        name: "secret_index",
        key_ordinal: 1,
        is_disabled: false,
      },
      {
        tableName: "secret_table",
        name: "secret_index",
        key_ordinal: 2,
        is_disabled: false,
      },
    ],
    constraints: [],
    foreignKeys: [
      {
        tableName: "secret_table",
        name: "secret_fk",
        targetSchema: "dbo",
        targetTable: "secret_parent",
        is_disabled: false,
        is_not_trusted: false,
      },
    ],
  };
  const before = normalizeM9SqlServer(raw, profile, true);
  assert.equal(before.objects[0].components.length, 4);
  const reorder = normalizeM9SqlServer(
    { ...raw, indexes: [...raw.indexes].reverse() },
    profile,
    true,
  );
  assert.deepEqual(before, reorder);
  const after = normalizeM9SqlServer(
    {
      ...raw,
      columns: [{ ...raw.columns[0], max_length: 8 }],
      indexes: [raw.indexes[0]],
      foreignKeys: [],
    },
    profile,
    true,
  );
  const report = compareSqlServerCatalogs(before, after);
  assert.deepEqual(
    report.componentChanges
      .map((c) => [c.component, c.kind])
      .sort(),
    [
      ["column", "DECLARED_CHANGED"],
      ["foreign-key", "UNKNOWN"],
      ["index", "DECLARED_CHANGED"],
    ],
  );
  assert.ok(report.changes[0].components.includes("COMPONENT_METADATA"));
  assert.ok(report.impacted.includes(before.objects[0].identitySha256));
  assert.doesNotMatch(JSON.stringify([before, after, report]), /secret_/);
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(
        locale,
        "sqlServerMetadataCompare",
        report,
      ).tables.some((t) =>
        t.rows.some((row) => row.includes("foreign-key")),
      ),
    );
  const historical = structuredClone(before);
  delete historical.objects[0].components;
  assert.ok(
    compareSqlServerCatalogs(historical, before).componentChanges.every(
      (c) => c.kind === "UNKNOWN",
    ),
  );
  assert.throws(() =>
    normalizeM9SqlServer(
      { ...raw, columns: [raw.columns[0], raw.columns[0]] },
      profile,
      true,
    ),
  );
  assert.throws(() =>
    parseSqlServerCatalog({
      ...before,
      objects: [
        {
          ...before.objects[0],
          components: [
            ...before.objects[0].components,
            before.objects[0].components[0],
          ],
        },
      ],
    }),
  );
});


test("SQL Server redacted native metadata tracks identity and computed definitions without mutable row state", async () => {
  const { normalizeM9SqlServer } = await import(
    "../dist/packages/adapters/src/m9-source-normalize.js"
  );
  const profile = {
    engine: "sqlserver",
    version: "16.0.1000.6",
    database: "private_database",
    scope: "dbo",
  };
  const raw = {
    version: profile.version,
    tables: [{ name: "private_table", temporal_type: 0 }],
    columns: [
      {
        tableName: "private_table",
        name: "private_column",
        identitySeed: "1",
        identityIncrement: "1",
        computedDefinition: null,
      },
    ],
    indexes: [],
    constraints: [],
    foreignKeys: [],
  };
  const before = normalizeM9SqlServer(raw, profile, true);
  const after = normalizeM9SqlServer(
    {
      ...raw,
      columns: [{ ...raw.columns[0], identityIncrement: "2" }],
    },
    profile,
    true,
  );
  const review = compareSqlServerCatalogs(before, after);
  assert.equal(review.componentChanges.length, 1);
  assert.equal(review.componentChanges[0].component, "column");
  assert.equal(review.componentChanges[0].kind, "DECLARED_CHANGED");
  assert.doesNotMatch(JSON.stringify(review), /private_/);
  assert.throws(
    () =>
      normalizeM9SqlServer(
        {
          ...raw,
          columns: [{ ...raw.columns[0], tableName: "unknown_table" }],
        },
        profile,
        true,
      ),
    /METADATA_BINDING/,
  );
});
