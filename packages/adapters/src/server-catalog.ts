import { normalizeServerCatalog } from "./relational-catalog-service.js";
import { createHash } from "node:crypto";
import type { ServerFamily } from "../../core/src/server-runtime-policy.js";
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const identifier = (v: string) => {
  if (!/^[a-z][a-z0-9_]{0,47}$/.test(v))
    throw Error("SERVER_CATALOG_IDENTIFIER");
  return v;
};
const q = (v: string) =>
  String.fromCharCode(96) + identifier(v) + String.fromCharCode(96);
function rows(raw: string, width: number, max = 2048) {
  const result =
    raw === ""
      ? []
      : raw
          .trimEnd()
          .split("\n")
          .map((r) => r.split("\t"));
  if (
    result.length > max ||
    result.some(
      (r) =>
        r.length !== width ||
        r.some((v) => v.length > 4096 || v.includes("\r") || v.includes("\0")),
    )
  )
    throw Error("SERVER_CATALOG_SHAPE");
  return result;
}
export type ServerQuery = (sql: string) => Promise<string>;
const scope = "TABLE_SCHEMA='persistivo_fixture'";
export async function readOwnedServerCatalog(
  query: ServerQuery,
  family: ServerFamily,
) {
  const tables = rows(
    await query(
      "SELECT TABLE_NAME,ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE " +
        scope +
        " ORDER BY TABLE_NAME LIMIT 129",
    ),
    3,
    128,
  );
  if (tables.some((t) => t[1] !== "InnoDB" || t[2] !== "utf8mb4_bin"))
    throw Error("SERVER_STORAGE_POLICY");
  const columns = rows(
    await query(
      "SELECT TABLE_NAME,COLUMN_NAME,ORDINAL_POSITION,COLUMN_TYPE,IS_NULLABLE,IF(COLUMN_DEFAULT IS NULL,'NULL',HEX(COLUMN_DEFAULT)),COLUMN_KEY,COALESCE(COLLATION_NAME,'NULL') FROM information_schema.COLUMNS WHERE " +
        scope +
        " ORDER BY TABLE_NAME,ORDINAL_POSITION LIMIT 2049",
    ),
    8,
  );
  const constraints = rows(
    await query(
      "SELECT TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE FROM information_schema.TABLE_CONSTRAINTS WHERE " +
        scope +
        " ORDER BY TABLE_NAME,CONSTRAINT_NAME LIMIT 2049",
    ),
    3,
  );
  const indexes = rows(
    await query(
      "SELECT TABLE_NAME,INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COALESCE(COLUMN_NAME,'NULL'),COALESCE(COLLATION,'NULL'),INDEX_TYPE," +
        (family === "mysql" ? "IS_VISIBLE" : "IGNORED") +
        " FROM information_schema.STATISTICS WHERE " +
        scope +
        " ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX LIMIT 2049",
    ),
    8,
  );
  const foreignKeys = rows(
    await query(
      "SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION,REFERENCED_TABLE_SCHEMA,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE " +
        scope +
        " AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION LIMIT 2049",
    ),
    7,
  );
  if (foreignKeys.some((row) => row[4] !== "persistivo_fixture"))
    throw Error("SERVER_CATALOG_FOREIGN_SCOPE");
  const rules = rows(
    await query(
      "SELECT TABLE_NAME,CONSTRAINT_NAME,UPDATE_RULE,DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='persistivo_fixture' ORDER BY TABLE_NAME,CONSTRAINT_NAME LIMIT 2049",
    ),
    4,
  );
  return { family, tables, columns, constraints, indexes, foreignKeys, rules };
}
export async function ownedServerSnapshot(
  query: ServerQuery,
  family: ServerFamily,
  context?: { version: string; identity: string },
) {
  const catalog = await readOwnedServerCatalog(query, family);
  const data = [];
  let totalRows = 0,
    totalBytes = Buffer.byteLength(JSON.stringify(catalog));
  if (totalBytes > 1048576) throw Error("SERVER_SNAPSHOT_BUDGET");
  for (const [table] of catalog.tables) {
    const name = identifier(table!),
      cols = catalog.columns.filter((c) => c[0] === name),
      primary = cols.filter((c) => c[6] === "PRI");
    if (primary.length !== 1 || !cols.length)
      throw Error("SERVER_PRIMARY_POLICY");
    const select = cols
      .map(
        (c) =>
          "IF(" +
          q(c[1]!) +
          " IS NULL,'N',CONCAT('V',HEX(CAST(" +
          q(c[1]!) +
          " AS CHAR))))",
      )
      .join(",");
    const records = rows(
      await query(
        "SELECT " +
          select +
          " FROM " +
          q(name) +
          " ORDER BY " +
          q(primary[0]![1]!) +
          " LIMIT 1025",
      ),
      cols.length,
      1024,
    );
    totalRows += records.length;
    totalBytes += Buffer.byteLength(JSON.stringify(records));
    if (totalRows > 1024 || totalBytes > 1048576)
      throw Error("SERVER_SNAPSHOT_BUDGET");
    data.push({ name, rows: records.length, sha256: hash(records) });
  }
  return {
    schemaSha256: hash(catalog),
    dataSha256: hash(data),
    tables: catalog.tables.length,
    rows: data.reduce((n, r) => n + r.rows, 0),
    ...(context
      ? {
          catalog: normalizeServerCatalog(
            family,
            context.version,
            "persistivo_fixture",
            context.identity,
            {
              ...catalog,
              constraints: catalog.constraints,
              foreignKeys: catalog.foreignKeys,
            },
          ),
        }
      : {}),
  };
}
