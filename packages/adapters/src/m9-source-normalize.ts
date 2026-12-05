import {
  parseSqlServerCatalog,
  sqlServerOmissions,
  type SqlServerRiskCode,
} from "../../core/src/sqlserver-catalog.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import {
  type SqlServerCatalogComponent,
  sqlServerComponentKinds,
} from "../../core/src/sqlserver-catalog-components.js";
import { parseMongoMetadata } from "../../core/src/mongodb-metadata.js";
import { hash } from "./runtime-preflight.js";
import type { M9Source } from "../../core/src/m9-source-contract.js";
const digest = (v: unknown) => hash(JSON.stringify(v));
function obj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("M9_METADATA_OBJECT");
  return v as Record<string, unknown>;
}
function name(v: unknown): string {
  if (typeof v !== "string" || !v.length || v.length > 255 || v.includes("\0"))
    throw Error("M9_METADATA_NAME");
  return v;
}
function rows(v: unknown, limit: number) {
  if (!Array.isArray(v) || v.length > limit) throw Error("M9_METADATA_LIMIT");
  return v.map(obj);
}
export function mongoIndexDefinitionSha256(index: Record<string, unknown>) {
  const { name: _, ns: __, ...definition } = index;
  return digest(definition);
}
export function normalizeM9Mongo(raw: unknown, p: M9Source) {
  const v = exactRecord(raw, ["version", "collections"]);
  if (v.version !== p.version || p.engine !== "mongodb")
    throw Error("M9_METADATA_VERSION");
  const scopeSha256 = digest([p.engine, p.database]);
  const collections = rows(v.collections, 100).map((value) => {
    const c = exactRecord(value, ["name", "options", "indexes"]),
      collection = name(c.name),
      options = obj(c.options);
    const { validator, ...other } = options;
    const indexes = rows(c.indexes, 64).map((i) => {
      const indexName = name(i.name);
      return {
        identitySha256: digest([scopeSha256, collection, indexName]),
        definitionSha256: mongoIndexDefinitionSha256(i),
      };
    });
    return {
      identitySha256: digest([scopeSha256, collection]),
      validatorSha256: validator === undefined ? null : digest(validator),
      optionsSha256: digest(other),
      indexes,
    };
  });
  // Views and system collections deliberately excluded; never imply full catalog.
  return parseMongoMetadata({
    schemaVersion: 1,
    kind: "mongodb-metadata-projection",
    version: p.version,
    scopeSha256,
    coverage: "partial",
    collections,
  });
}
// Group composite indexes and foreign keys by their exact declared names.
// Their member rows are included in the definition digest, never returned raw.
function sqlServerComponents(
  tableKey: string,
  table: Record<string, unknown>,
  groups: Record<string, unknown>[][],
  strict: boolean,
): SqlServerCatalogComponent[] | undefined {
  if (groups.some((g) => g.some((row) => row.name === undefined))) {
    if (strict) throw Error("M9_METADATA_COMPONENT_NAME");
    return undefined;
  }
  const components: SqlServerCatalogComponent[] = [
    {
      kind: "table",
      identitySha256: digest([tableKey, "table"]),
      definitionSha256: digest(table),
    },
  ];
  for (const [i, rows] of groups.entries()) {
    const kind = sqlServerComponentKinds[i + 1]!;
    const byName = new Map<string, Set<string>>();
    for (const row of rows) {
      const identifier = name(row.name);
      const members = byName.get(identifier) ?? new Set<string>();
      if (kind === "column" || kind === "check") {
        if (members.size) throw Error("M9_METADATA_COMPONENT_DUPLICATE");
      }
      const definition = JSON.stringify(row);
      if (members.has(definition))
        throw Error("M9_METADATA_COMPONENT_DUPLICATE");
      members.add(definition);
      byName.set(identifier, members);
    }
    for (const [identifier, members] of byName)
      components.push({
        kind,
        identitySha256: digest([tableKey, kind, identifier]),
        definitionSha256: digest([...members].sort()),
      });
  }
  return components;
}

export function normalizeM9SqlServer(
  raw: unknown,
  p: M9Source,
  requireRiskMetadata = false,
) {
  const v = exactRecord(raw, [
    "version",
    "tables",
    "columns",
    "indexes",
    "constraints",
    "foreignKeys",
  ]);
  if (v.version !== p.version || p.engine !== "sqlserver")
    throw Error("M9_METADATA_VERSION");
  const tables = rows(v.tables, 1000),
    groups = ["columns", "indexes", "constraints", "foreignKeys"].map((key) =>
      rows(v[key], 10000),
    );
  const known = new Set(tables.map((t) => name(t.name)));
  if (known.size !== tables.length) throw Error("M9_METADATA_BINDING");
  const byTable = new Map(
    [...known].map((table) => [
      table,
      groups.map(() => [] as Record<string, unknown>[]),
    ]),
  );
  for (const [index, group] of groups.entries())
    for (const row of group) {
      const local = byTable.get(name(row.tableName));
      if (!local) throw Error("M9_METADATA_BINDING");
      local[index]!.push(row);
    }
  const key = (schema: string, table: string) => digest([schema, table]);
  const objects = tables
    .map((table) => {
      const tableName = name(table.name),
        local = byTable.get(tableName)!;
      const parts = local.map((g) => g.map((r) => JSON.stringify(r)).sort());
      const dependencies = [
        ...new Set(
          local[3]!.map((r) => key(name(r.targetSchema), name(r.targetTable))),
        ),
      ].sort();
      const constraints = [...local[2]!, ...local[3]!],
        indexes = local[1]!;
      const risks = new Set<SqlServerRiskCode>();
      const known =
        constraints.every(
          (r) =>
            typeof r.is_disabled === "boolean" &&
            typeof r.is_not_trusted === "boolean",
        ) && indexes.every((r) => typeof r.is_disabled === "boolean");
      if (requireRiskMetadata && !known) throw Error("M9_METADATA_RISK_SHAPE");
      if (known) {
        if (constraints.some((r) => r.is_disabled === true))
          risks.add("SQLSERVER_CONSTRAINT_DISABLED");
        if (constraints.some((r) => r.is_not_trusted === true))
          risks.add("SQLSERVER_CONSTRAINT_UNTRUSTED");
        if (indexes.some((r) => r.is_disabled === true))
          risks.add("SQLSERVER_INDEX_DISABLED");
      }
      const tableKey = key(p.scope, tableName);
      const components = sqlServerComponents(
        tableKey,
        table,
        local,
        requireRiskMetadata,
      );
      return {
        identitySha256: tableKey,
        definitionSha256: digest([table, ...parts]),
        ...(components ? { components } : {}),
        dependencies,
        ...(known ? { riskCodes: [...risks].sort() } : {}),
      };
    })
    .sort((a, b) => a.identitySha256.localeCompare(b.identitySha256));
  return parseSqlServerCatalog({
    schemaVersion: 1,
    kind: "sqlserver-metadata-projection",
    version: p.version,
    scopeSha256: digest([p.engine, p.database, p.scope]),
    coverage: "partial",
    objects,
    omissions: sqlServerOmissions,
  });
}
