import type { EngineFamily } from "./engine-registry.js";

type FieldType = "integer" | "decimal-2" | "text";
type Field = { name: string; type: FieldType };
export type ProjectionScope = {
  schemaVersion: 1;
  table: string;
  keys: string[];
  fields: Field[];
  collation: "utf8-binary";
  maxRows: 1024;
  maxBytes: 1048576;
  expectedSha256: string;
};

const identifier = (v: unknown): string => {
  if (
    typeof v !== "string" ||
    !/^[a-z][a-z0-9_]{0,47}$/.test(v) ||
    v.startsWith("sqlite_") ||
    v.startsWith("persistivo_")
  )
    throw Error("INVALID_PROJECTION_IDENTIFIER");
  return v;
};

export function compileProjection(
  engine: EngineFamily,
  table: string,
  keys: unknown,
  fields: unknown,
  expectedSha256: unknown,
  quote: (v: string) => string,
  schema?: "persistivo_workspace",
) {
  identifier(table);
  if (
    !Array.isArray(keys) ||
    keys.length < 1 ||
    keys.length > 8 ||
    !Array.isArray(fields) ||
    fields.length < 1 ||
    fields.length > 16 ||
    typeof expectedSha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(expectedSha256)
  )
    throw Error("INVALID_PROJECTION_SCOPE");
  const keyNames = keys.map(identifier);
  const selected = fields.map((value): Field => {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Object.keys(value).length !== 2 ||
      !Object.hasOwn(value, "name") ||
      !Object.hasOwn(value, "type")
    )
      throw Error("INVALID_PROJECTION_FIELD");
    const name = identifier(value.name);
    if (
      value.type !== "integer" &&
      value.type !== "decimal-2" &&
      value.type !== "text"
    )
      throw Error("INVALID_PROJECTION_TYPE");
    if (value.type === "decimal-2" && engine === "sqlite")
      throw Error("SQLITE_DECIMAL_UNSUPPORTED");
    return { name, type: value.type };
  });
  if (
    new Set(selected.map((f) => f.name)).size !== selected.length ||
    new Set(keyNames).size !== keyNames.length ||
    keyNames.some((key) => !selected.some((f) => f.name === key))
  )
    throw Error("INVALID_PROJECTION_KEYS");
  const projection: ProjectionScope = {
    schemaVersion: 1,
    table,
    keys: keyNames,
    fields: selected,
    collation: "utf8-binary",
    maxRows: 1024,
    maxBytes: 1048576,
    expectedSha256,
  };
  const expressions = selected.map((f, i) => {
    const col = quote(f.name);
    const nativeType =
      f.type === "integer"
        ? "data_type IN ('bigint','integer','int','smallint','tinyint')"
        : f.type === "decimal-2"
          ? "data_type IN ('numeric','decimal') AND numeric_scale=2"
          : "data_type IN ('text','varchar','character varying','char','character')";
    const guard =
      engine === "sqlite"
        ? "typeof(" + col + ")='" + f.type + "'"
        : "EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=" +
          (schema
            ? "'" + schema + "'"
            : engine === "postgresql"
              ? "current_schema()"
              : "DATABASE()") +
          " AND table_name='" +
          table +
          "' AND column_name='" +
          f.name +
          "' AND " +
          nativeType +
          ")";
    const encoded =
      engine === "postgresql"
        ? "encode(convert_to(CAST(" + col + " AS text),'UTF8'),'hex')"
        : "HEX(CAST(" +
          col +
          " AS " +
          (engine === "sqlite" ? "TEXT" : "CHAR") +
          "))";
    const prefix =
      f.type === "integer" ? "I" : f.type === "decimal-2" ? "D" : "T";
    const tagged =
      engine === "mysql" || engine === "mariadb"
        ? "CONCAT('" + prefix + "'," + encoded + ")"
        : "'" + prefix + "' || " + encoded;
    return (
      "CASE WHEN " +
      col +
      " IS NULL THEN 'N' WHEN " +
      guard +
      " THEN " +
      tagged +
      " ELSE 'X' END AS " +
      quote("v" + i)
    );
  });
  return {
    projection,
    sql:
      "SELECT " +
      expressions.join(", ") +
      " FROM " +
      (schema ? quote(schema) + "." : "") +
      quote(table) +
      " LIMIT 1025",
  };
}

// Canonical form is independent of database ordering and locale. Tags retain
// NULL, exact integer/decimal and text distinctions without numeric coercion.
export function canonicalProjection(
  scope: ProjectionScope,
  rows: readonly (readonly unknown[])[],
):
  | { result: "OBSERVED"; canonical: string }
  | { result: "FAIL" | "INCONCLUSIVE" } {
  if (rows.length > scope.maxRows) return { result: "INCONCLUSIVE" };
  const keyIndexes = scope.keys.map((key) =>
    scope.fields.findIndex((f) => f.name === key),
  );
  const seen = new Set<string>();
  const normalized: { key: string; row: string[] }[] = [];
  let bytes = 0;
  for (const row of rows) {
    if (row.length !== scope.fields.length) return { result: "INCONCLUSIVE" };
    const cells: string[] = [];
    for (const [i, cell] of row.entries()) {
      if (typeof cell !== "string" || cell.length > 8193)
        return { result: "INCONCLUSIVE" };
      bytes += cell.length;
      if (bytes > scope.maxBytes) return { result: "INCONCLUSIVE" };
      if (cell === "N") {
        cells.push(cell);
        continue;
      }
      const type = scope.fields[i]!.type;
      const prefix =
        type === "integer" ? "I" : type === "decimal-2" ? "D" : "T";
      const hex = cell.slice(1);
      if (cell[0] !== prefix || !/^(?:[0-9a-fA-F]{2})*$/.test(hex))
        return { result: "INCONCLUSIVE" };
      const raw = Buffer.from(hex, "hex");
      let value: string;
      try {
        value = new TextDecoder("utf-8", {
          fatal: true,
          ignoreBOM: true,
        }).decode(raw);
      } catch {
        return { result: "INCONCLUSIVE" };
      }
      if (
        (type === "integer" && !/^(?:0|-?[1-9]\d{0,18})$/.test(value)) ||
        (type === "decimal-2" && !/^-?(?:0|[1-9]\d{0,11})\.\d{2}$/.test(value))
      )
        return { result: "INCONCLUSIVE" };
      cells.push(
        prefix +
          (value === "-0.00" && type === "decimal-2"
            ? "302e3030"
            : hex.toLowerCase()),
      );
    }
    const key = keyIndexes.map((i) => cells[i]);
    if (key.some((v) => v === "N" || v === undefined))
      return { result: "FAIL" };
    const serialized = JSON.stringify(key);
    if (seen.has(serialized)) return { result: "FAIL" };
    seen.add(serialized);
    normalized.push({ key: serialized, row: cells });
  }
  normalized.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return {
    result: "OBSERVED",
    canonical: JSON.stringify({
      schemaVersion: scope.schemaVersion,
      table: scope.table,
      keys: scope.keys,
      fields: scope.fields,
      collation: scope.collation,
      rows: normalized.map((v) => v.row),
    }),
  };
}
