import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseRelationalCatalog,
  catalogDependencies,
  compareRelationalCatalogs,
} from "../dist/packages/core/src/relational-catalog.js";
import { normalizeServerCatalog } from "../dist/packages/adapters/src/relational-catalog-service.js";
import {
  parseServerSource,
  serverSourceArguments,
  serverSourceOptions,
  serverSourceProgram,
  parseServerSourceResult,
} from "../dist/packages/adapters/src/server-source.js";
const h = (c) => c.repeat(64),
  object = (key, digest, dependencies = []) => ({
    key: h(key),
    digest: h(digest),
    dependencies: dependencies.map(h),
  });
const catalog = (objects) => ({
  schemaVersion: 1,
  family: "mysql",
  version: "8.4.4",
  scopeSha256: h("a"),
  sourceSha256: h("b"),
  objects,
  omissions: ["RAW_NAMES"],
});
test("catalog dependency graph preserves missing edges and cycles, drift refuses different source/version/dialect", () => {
  const a = catalog([object("c", "1", ["d"]), object("d", "2")]);
  assert.deepEqual(catalogDependencies(a).order, [h("d"), h("c")]);
  const cyclic = catalog([
    object("c", "1", ["d"]),
    object("d", "2", ["c", "e"]),
  ]);
  assert.deepEqual(catalogDependencies(cyclic).cycles, [h("c"), h("d")]);
  assert.deepEqual(catalogDependencies(cyclic).unresolved, [h("e")]);
  assert.equal(catalogDependencies(cyclic).order, null);
  const b = catalog([object("c", "3"), object("e", "4")]);
  assert.deepEqual(
    compareRelationalCatalogs(a, b).changes.map((x) => x.kind),
    ["changed", "removed", "added"],
  );
  for (const change of [
    { sourceSha256: h("f") },
    { family: "mariadb", version: "11.4.5" },
    { version: "8.4.5" },
    { omissions: [] },
  ])
    assert.equal(
      compareRelationalCatalogs(a, { ...a, ...change }).comparable,
      false,
    );
  assert.throws(
    () => parseRelationalCatalog(catalog([object("c", "1"), object("c", "2")])),
    /DUPLICATE/,
  );
  assert.throws(() => parseRelationalCatalog({ ...a, raw: "secret" }), /SHAPE/);
});
const profile = (engine = "mysql") =>
  parseServerSource({
    schemaVersion: 1,
    kind: "relational-metadata-source",
    engine,
    version: engine === "mysql" ? "8.4.4" : "11.4.5",
    host: "127.0.0.1",
    ip: "127.0.0.1",
    port: 3306,
    scope: "fixture",
    role: "metadata",
    caFile: "ca.pem",
    caSha256: h("a"),
    clientSha256: h("b"),
  });
const hex = (v) => Buffer.from(v).toString("hex").toUpperCase();
const row = (a) => a.map(hex).join("\t");
function response(p, extraGrant = "") {
  const tick = String.fromCharCode(96),
    account = tick + "metadata" + tick + "@" + tick + "%" + tick;
  return (
    [
      "persistivo_profile",
      p.version +
        (p.engine === "mariadb" ? "-MariaDB" : "") +
        "\tmetadata@%\t3306\t1",
      "persistivo_tls",
      "Ssl_cipher\tTLS_AES_256_GCM_SHA384",
      "Ssl_version\tTLSv1.3",
      "persistivo_grants",
      "GRANT USAGE ON *.* TO " + account,
      "GRANT REFERENCES ON " + tick + "fixture" + tick + ".* TO " + account,
      ...(extraGrant ? [extraGrant] : []),
      "persistivo_tables",
      row(["private_table", "InnoDB", "utf8mb4_bin", "BASE TABLE"]),
      "persistivo_columns",
      row([
        "private_table",
        "private_col",
        "1",
        "bigint",
        "NO",
        "SECRET_CANARY",
        "PRI",
        "NULL",
        "",
        "NULL",
      ]),
      "persistivo_constraints",
      "persistivo_indexes",
      "persistivo_foreignKeys",
      "persistivo_rules",
      "persistivo_end",
    ].join("\n") + "\n"
  );
}
test("metadata source enforces pinned numeric TLS identity and a strict metadata-only role", () => {
  for (const engine of ["mysql", "mariadb"]) {
    const p = profile(engine),
      args = serverSourceArguments(p, "/tmp/private");
    assert.ok(args.includes("--host=127.0.0.1"));
    assert.ok(args.includes("--local-infile=0"));
    assert.ok(
      args.includes(
        engine === "mysql"
          ? "--ssl-mode=VERIFY_IDENTITY"
          : "--ssl-verify-server-cert",
      ),
    );
    assert.match(serverSourceProgram(p), /START TRANSACTION READ ONLY/);
    assert.match(
      serverSourceProgram(p),
      engine === "mysql" ? /IS_VISIBLE/ : /IGNORED/,
    );
    assert.ok(!args.join(" ").includes("SECRET_CANARY"));
    assert.match(serverSourceOptions(p, 'a"b\\c'), /password="a\\"b\\\\c"/);
    assert.throws(() => serverSourceOptions(p, "bad\npassword"));
    const report = parseServerSourceResult(response(p), p);
    assert.equal(report.snapshot.family, engine);
    assert.equal(report.snapshot.objects.length, 1);
    assert.ok(!JSON.stringify(report).includes("SECRET_CANARY"));
    assert.ok(!JSON.stringify(report).includes("private_table"));
    assert.throws(
      () =>
        parseServerSourceResult(
          response(p, "GRANT SELECT ON *.* TO metadata"),
          p,
        ),
      /BLOCKED/,
    );
    assert.throws(
      () =>
        parseServerSourceResult(response(p).replace("TLSv1.3", "TLSv1.1"), p),
      /BLOCKED/,
    );
    assert.throws(
      () =>
        parseServerSourceResult(
          response(p).replace("\t3306\t1", "\t3306\t0"),
          p,
        ),
      /BLOCKED/,
    );
  }
});
test("server metadata dependencies retain cross-schema identities, rejects orphan metadata", () => {
  const sections = {
    tables: [
      ["a", "InnoDB"],
      ["b", "InnoDB"],
    ],
    columns: [],
    constraints: [],
    indexes: [],
    foreignKeys: [["a", "fk", "id", "1", "s", "b", "id"]],
    rules: [],
  };
  const s = normalizeServerCatalog("mysql", "8.4.4", "s", "source", sections);
  assert.equal(catalogDependencies(s).unresolved.length, 0);
  const other = normalizeServerCatalog("mysql", "8.4.4", "s", "source", {
    ...sections,
    foreignKeys: [["a", "fk", "id", "1", "other", "b", "id"]],
  });
  assert.equal(catalogDependencies(other).unresolved.length, 1);
  assert.throws(
    () =>
      normalizeServerCatalog("mysql", "8.4.4", "s", "source", {
        ...sections,
        columns: [["missing"]],
      }),
    /UNBOUND/,
  );
});

test("field-level drift is independently identified while column names and defaults remain redacted", () => {
  const sections = {
    tables: [["account", "InnoDB", "utf8mb4_bin", "BASE TABLE"]],
    columns: [
      [
        "account",
        "private_field",
        "1",
        "bigint",
        "NO",
        "SECRET_CANARY",
        "PRI",
        "NULL",
        "",
        "NULL",
      ],
    ],
    constraints: [],
    indexes: [],
    foreignKeys: [],
    rules: [],
  };
  const a = normalizeServerCatalog("mysql", "8.4.4", "s", "source", sections);
  const b = normalizeServerCatalog("mysql", "8.4.4", "s", "source", {
    ...sections,
    columns: [
      [
        "account",
        "private_field",
        "1",
        "varchar(32)",
        "YES",
        "NULL",
        "",
        "utf8mb4_bin",
        "",
        "utf8mb4",
      ],
    ],
  });
  assert.equal(
    a.objects[0].components
      .find((c) => c.kind === "column")
      .flags.includes("NOT_NULL"),
    true,
  );
  const drift = compareRelationalCatalogs(a, b);
  assert.equal(drift.comparable, true);
  assert.equal(drift.componentChanges.length, 1);
  assert.equal(drift.componentChanges[0].component, "column");
  assert.equal(drift.componentChanges[0].typeTransition, "conversion-unknown");
  assert.equal(drift.componentChanges[0].certainty, "declared-only");
  assert.ok(!JSON.stringify(a).includes("private_field"));
  assert.ok(!JSON.stringify(a).includes("SECRET_CANARY"));
  const forged = structuredClone(a);
  forged.objects[0].components[0].flags.push("secret-data");
  assert.throws(() => parseRelationalCatalog(forged), /CATALOG_COMPONENT/);
});

test("overlapping relational cycles include every actual member, not dependents", () => {
  const graph = catalog([
    object("a", "1", ["b", "c"]),
    object("b", "2", ["a"]),
    object("c", "3", ["b"]),
    object("d", "4", ["c"]),
    object("e", "5", ["e"]),
    object("f", "6"),
  ]);
  const report = catalogDependencies(graph);
  assert.deepEqual(report.cycles, ["a", "b", "c", "e"].map(h));
  assert.equal(report.order, null);
  assert.deepEqual(report.unresolved, []);
  const reversed = {
    ...graph,
    objects: [...graph.objects].reverse().map((o) => ({
      ...o,
      dependencies: [...o.dependencies].reverse(),
    })),
  };
  assert.deepEqual(catalogDependencies(reversed), report);
});

test("acyclic relational order is deterministic and dependency-first", () => {
  const graph = catalog([
    object("a", "1", ["c", "b"]),
    object("b", "2"),
    object("c", "3"),
    object("d", "4", ["a"]),
  ]);
  const report = catalogDependencies(graph);
  assert.deepEqual(report.order, ["b", "c", "a", "d"].map(h));
  assert.deepEqual(report.cycles, []);
  const reversed = {
    ...graph,
    objects: [...graph.objects].reverse().map((o) => ({
      ...o,
      dependencies: [...o.dependencies].reverse(),
    })),
  };
  assert.deepEqual(catalogDependencies(reversed), report);
  assert.equal(
    catalogDependencies(catalog([object("a", "1", ["b"])])).order,
    null,
  );
});

test("catalog type shape changes and historical omissions stay distinguishable", () => {
  const sections = {
    tables: [["t", "InnoDB"]],
    columns: [["t", "id", "1", "bigint", "NO", "NULL", "PRI"]],
    constraints: [],
    indexes: [],
    foreignKeys: [],
    rules: [],
  };
  const before = normalizeServerCatalog("mysql", "8.4.4", "s", "src", sections);
  const after = normalizeServerCatalog("mysql", "8.4.4", "s", "src", {
    ...sections,
    columns: [["t", "id", "1", "int", "NO", "NULL", "PRI"]],
  });
  const drift = compareRelationalCatalogs(before, after);
  assert.equal(drift.componentChanges[0].typeTransition, "narrowing");
  const historical = structuredClone(before);
  for (const component of historical.objects[0].components)
    delete component.typeShape;
  const partial = compareRelationalCatalogs(historical, before);
  assert.equal(partial.componentChanges[0].certainty, "unknown");
  assert.equal(
    partial.componentChanges[0].typeTransition,
    "conversion-unknown",
  );
  const absent = compareRelationalCatalogs(before, { ...before, objects: [] });
  assert.equal(absent.changes[0].certainty, "unknown");
  assert.equal(absent.release, "INCONCLUSIVE");
});

test("server catalog digest ignores row ordering but retains ordinal changes", () => {
  const sections = {
    tables: [["t", "InnoDB"]],
    columns: [
      ["t", "a", "1", "int", "NO", "NULL", ""],
      ["t", "b", "2", "bigint", "YES", "NULL", ""],
    ],
    constraints: [],
    indexes: [],
    foreignKeys: [],
    rules: [],
  };
  for (const [family, version] of [
    ["mysql", "8.4.4"],
    ["mariadb", "11.4.5"],
  ]) {
    const capture = (rows) =>
      normalizeServerCatalog(family, version, "s", "src", {
        ...sections,
        columns: rows,
      });
    const a = capture(sections.columns);
    const b = capture([...sections.columns].reverse());
    assert.deepEqual(a, b);
    assert.deepEqual(compareRelationalCatalogs(a, b).changes, []);
    const moved = capture(
      sections.columns.map((r) => [
        ...r.slice(0, 2),
        r[2] === "1" ? "2" : "1",
        ...r.slice(3),
      ]),
    );
    assert.equal(compareRelationalCatalogs(a, moved).changes.length, 1);
    assert.equal(
      compareRelationalCatalogs(a, moved).componentChanges.length,
      2,
    );
    const legacy = {
      ...a,
      omissions: a.omissions.filter((o) => o !== "CANONICAL_ROW_DIGEST"),
    };
    assert.equal(compareRelationalCatalogs(legacy, a).comparable, false);
  }
});

test("imported server catalog rejects out-of-dialect type shapes", () => {
  for (const [family, version, invalidScale] of [
    ["mysql", "8.4.4", 31],
    ["mariadb", "11.4.5", 39],
  ]) {
    const snapshot = normalizeServerCatalog(family, version, "s", "src", {
      tables: [["t", "InnoDB"]],
      columns: [["t", "id", "1", "decimal(65,2)", "NO", "NULL", ""]],
      constraints: [],
      indexes: [],
      foreignKeys: [],
      rules: [],
    });
    const column = snapshot.objects[0].components.find(
      (c) => c.kind === "column",
    );
    assert.deepEqual(column.typeShape, {
      kind: "decimal",
      precision: 65,
      scale: 2,
    });
    const changed = structuredClone(snapshot);
    changed.objects[0].components.find(
      (c) => c.kind === "column",
    ).typeShape.scale = invalidScale;
    assert.throws(() => parseRelationalCatalog(changed));
    assert.throws(() => compareRelationalCatalogs(snapshot, changed));
  }
});
