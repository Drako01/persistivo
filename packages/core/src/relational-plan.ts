import type { EngineFamily } from "./engine-registry.js";
import { compileM4Policy } from "./m4-policy.js";
import { relationalCommerceFixture } from "./relational-commerce-fixture.js";
import {
  compileProjection,
  type ProjectionScope,
} from "./integrity-projection.js";

export type RelationalFamily = Exclude<EngineFamily, "postgresql">;
export type Scalar = number | string | null;
export type CompiledStatement = {
  sql: string;
  durability: "transactional" | "implicit-commit";
  operation: string;
};
export type CompiledRejection = {
  id: string;
  sql: string;
  expectedCode: string;
  engineCode?: string;
};
export type CompiledCheck = {
  id: string;
  sql: string;
  expected: number;
  projection?: ProjectionScope;
  bound?: {
    sql: string;
    parameters: { type: "integer" | "decimal" | "text"; value: string }[];
  };
  lockProbe?: { sql: string; holdSql: string; timeoutMs: number };
  sqliteCheckConstraint?: { table: string; name: string };
};
type Field = {
  name: string;
  type: "integer" | "text" | "decimal";
  nullable: boolean;
  primary: boolean;
  defaultValue?: Scalar;
};
type Dialect = {
  family: EngineFamily;
  schema?: "persistivo_workspace";
  quote: (name: string) => string;
  type: (field: Field) => string;
  tableSuffix: string;
  ddl: "transactional" | "implicit-commit";
  dropIndex: (table: string, index: string) => string;
};
const tick = String.fromCharCode(96);
const mysqlQuote = (name: string) => tick + name + tick;
const sqliteQuote = (name: string) => '"' + name + '"';
const mysqlType = (f: Field) =>
  f.type === "decimal"
    ? "DECIMAL(12,2)"
    : f.type === "integer"
      ? "BIGINT"
      : "VARCHAR(128)";
const mariaType = mysqlType;
const sqliteType = (f: Field) => {
  if (f.type === "decimal") throw Error("SQLITE_DECIMAL_UNSUPPORTED");
  return f.type === "integer" ? "INTEGER" : "TEXT";
};
const mysql: Dialect = {
  family: "mysql",
  quote: mysqlQuote,
  type: mysqlType,
  tableSuffix: " ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin",
  ddl: "implicit-commit",
  dropIndex: (table, index) =>
    "DROP INDEX " + mysqlQuote(index) + " ON " + mysqlQuote(table),
};
const mariadb: Dialect = {
  family: "mariadb",
  quote: mysqlQuote,
  type: mariaType,
  tableSuffix: " ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin",
  ddl: "implicit-commit",
  dropIndex: (table, index) =>
    "DROP INDEX " + mysqlQuote(index) + " ON " + mysqlQuote(table),
};
const sqlite: Dialect = {
  family: "sqlite",
  quote: sqliteQuote,
  type: sqliteType,
  tableSuffix: " STRICT",
  ddl: "transactional",
  dropIndex: (_table, index) => "DROP INDEX " + sqliteQuote(index),
};
function dialect(family: RelationalFamily): Dialect {
  if (family === "mysql") return mysql;
  if (family === "mariadb") return mariadb;
  if (family === "sqlite") return sqlite;
  throw Error("UNSUPPORTED_RUNTIME_ENGINE");
}
function record(
  value: unknown,
  required: string[],
  optional: string[] = [],
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw Error("INVALID_RELATIONAL_RECORD");
  const r = value as Record<string, unknown>;
  if (
    required.some((k) => !Object.hasOwn(r, k)) ||
    Object.keys(r).some((k) => !required.includes(k) && !optional.includes(k))
  )
    throw Error("INVALID_RELATIONAL_FIELDS");
  return r;
}
function list(value: unknown, max: number, min = 0): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max)
    throw Error("RELATIONAL_LIST_LIMIT");
  return value;
}
function name(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[a-z][a-z0-9_]{0,47}$/.test(value) ||
    value.startsWith("sqlite_") ||
    value.startsWith("persistivo_")
  )
    throw Error("INVALID_RELATIONAL_IDENTIFIER");
  return value;
}
function bool(v: unknown): boolean {
  if (typeof v !== "boolean") throw Error("INVALID_RELATIONAL_BOOLEAN");
  return v;
}
function number(v: unknown, min = -1000000000, max = 1000000000): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max)
    throw Error("INVALID_RELATIONAL_NUMBER");
  return v;
}
function scalar(v: unknown): Scalar {
  if (v === null) return null;
  if (typeof v === "number") return number(v);
  if (typeof v === "string" && /^[A-Za-z0-9 _.-]{0,128}$/.test(v)) return v;
  throw Error("INVALID_RELATIONAL_SCALAR");
}
const literal = (v: Scalar) =>
  v === null ? "NULL" : typeof v === "number" ? String(v) : "'" + v + "'";
function names(value: unknown, max = 16): string[] {
  const result = list(value, max, 1).map(name);
  if (new Set(result).size !== result.length)
    throw Error("DUPLICATE_RELATIONAL_IDENTIFIER");
  return result;
}
function field(value: unknown): Field {
  const r = record(
    value,
    ["name", "type", "nullable", "primary"],
    ["defaultValue"],
  );
  if (r.type !== "integer" && r.type !== "text" && r.type !== "decimal")
    throw Error("INVALID_RELATIONAL_TYPE");
  const result: Field = {
    name: name(r.name),
    type: r.type,
    nullable: bool(r.nullable),
    primary: bool(r.primary),
  };
  if (result.primary && result.nullable) throw Error("NULLABLE_PRIMARY");
  if (Object.hasOwn(r, "defaultValue")) {
    const v = scalar(r.defaultValue);
    if (
      (v === null && !result.nullable) ||
      (v !== null &&
        (typeof v !== (result.type === "integer" ? "number" : "string") ||
          (result.type === "decimal" &&
            !/^-?(?:0|[1-9]\d{0,9})\.\d{2}$/.test(String(v)))))
    )
      throw Error("INVALID_RELATIONAL_DEFAULT");
    result.defaultValue = v;
  }
  return result;
}
function fieldSql(f: Field, d: Dialect): string {
  return (
    d.quote(f.name) +
    " " +
    d.type(f) +
    (f.nullable ? "" : " NOT NULL") +
    (f.defaultValue !== undefined
      ? " DEFAULT " + literal(f.defaultValue)
      : "") +
    (f.primary ? " PRIMARY KEY" : "")
  );
}
function compileOperation(value: unknown, d: Dialect): CompiledStatement {
  const r = record(
    value,
    ["kind"],
    [
      "table",
      "columns",
      "foreignKeys",
      "column",
      "index",
      "unique",
      "values",
      "value",
      "to",
      "whereColumn",
      "whereValue",
      "sourceTable",
      "sourceColumns",
    ],
  );
  const q = (v: unknown) => d.quote(name(v)),
    qualified = (v: unknown) => q(v);
  const ddl = (sql: string): CompiledStatement => ({
    sql,
    durability: d.ddl,
    operation: String(r.kind),
  });
  const dml = (sql: string): CompiledStatement => ({
    sql,
    durability: "transactional",
    operation: String(r.kind),
  });
  const keys = (required: string[], optional: string[] = []) =>
    record(value, ["kind", ...required], optional);
  if (r.kind === "create-table") {
    keys(["table", "columns"], ["foreignKeys"]);
    const fields = list(r.columns, 32, 1).map(field);
    if (
      new Set(fields.map((f) => f.name)).size !== fields.length ||
      fields.filter((f) => f.primary).length !== 1
    )
      throw Error("INVALID_RELATIONAL_PRIMARY");
    const fk = list(r.foreignKeys ?? [], 16).map((v) => {
      const f = record(v, [
        "name",
        "column",
        "targetTable",
        "targetColumn",
        "onDelete",
      ]);
      if (
        !["RESTRICT", "CASCADE", "SET NULL", "NO ACTION"].includes(
          String(f.onDelete),
        )
      )
        throw Error("INVALID_FK_ACTION");
      const column = name(f.column),
        local = fields.find((c) => c.name === column);
      if (!local || (f.onDelete === "SET NULL" && !local.nullable))
        throw Error("INVALID_FK_COLUMN");
      return (
        "CONSTRAINT " +
        q(f.name) +
        " FOREIGN KEY (" +
        q(column) +
        ") REFERENCES " +
        q(f.targetTable) +
        " (" +
        q(f.targetColumn) +
        ") ON DELETE " +
        String(f.onDelete)
      );
    });
    return ddl(
      "CREATE TABLE " +
        qualified(r.table) +
        " (" +
        [...fields.map((f) => fieldSql(f, d)), ...fk].join(", ") +
        ")" +
        d.tableSuffix,
    );
  }
  if (r.kind === "add-column") {
    keys(["table", "column"]);
    const f = field(r.column);
    if (f.primary || (!f.nullable && f.defaultValue === undefined))
      throw Error("UNSAFE_ADD_COLUMN");
    return ddl("ALTER TABLE " + q(r.table) + " ADD COLUMN " + fieldSql(f, d));
  }
  if (r.kind === "drop-column") {
    keys(["table", "column"]);
    return ddl("ALTER TABLE " + q(r.table) + " DROP COLUMN " + q(r.column));
  }
  if (r.kind === "rename-column") {
    keys(["table", "column", "to"]);
    return ddl(
      "ALTER TABLE " +
        q(r.table) +
        " RENAME COLUMN " +
        q(r.column) +
        " TO " +
        q(r.to),
    );
  }
  if (r.kind === "rename-table") {
    keys(["table", "to"]);
    return ddl("ALTER TABLE " + q(r.table) + " RENAME TO " + q(r.to));
  }
  if (r.kind === "drop-table") {
    keys(["table"]);
    return ddl("DROP TABLE " + q(r.table));
  }
  if (r.kind === "create-index") {
    keys(["table", "index", "columns", "unique"]);
    return ddl(
      "CREATE " +
        (bool(r.unique) ? "UNIQUE " : "") +
        "INDEX " +
        q(r.index) +
        " ON " +
        q(r.table) +
        " (" +
        names(r.columns).map(d.quote).join(", ") +
        ")",
    );
  }
  if (r.kind === "drop-index") {
    keys(["table", "index"]);
    return ddl(d.dropIndex(name(r.table), name(r.index)));
  }
  if (r.kind === "insert") {
    keys(["table", "columns", "values"]);
    const columns = names(r.columns, 32);
    const values = list(r.values, 32, 1).map(scalar);
    if (columns.length !== values.length) throw Error("INSERT_ARITY");
    return dml(
      "INSERT INTO " +
        q(r.table) +
        " (" +
        columns.map(d.quote).join(", ") +
        ") VALUES (" +
        values.map(literal).join(", ") +
        ")",
    );
  }
  if (r.kind === "copy-columns") {
    keys(["table", "columns", "sourceTable", "sourceColumns"]);
    const destination = names(r.columns, 32),
      source = names(r.sourceColumns, 32);
    if (destination.length !== source.length || r.table === r.sourceTable)
      throw Error("COPY_COLUMN_ARITY");
    return dml(
      "INSERT INTO " +
        q(r.table) +
        " (" +
        destination.map(d.quote).join(", ") +
        ") SELECT " +
        source.map(d.quote).join(", ") +
        " FROM " +
        q(r.sourceTable),
    );
  }
  if (r.kind === "backfill-null") {
    keys(["table", "column", "value"]);
    const v = scalar(r.value);
    if (v === null) throw Error("NULL_BACKFILL");
    return dml(
      "UPDATE " +
        q(r.table) +
        " SET " +
        q(r.column) +
        "=" +
        literal(v) +
        " WHERE " +
        q(r.column) +
        " IS NULL",
    );
  }
  if (r.kind === "update-equal") {
    keys(["table", "column", "value", "whereColumn", "whereValue"]);
    const v = scalar(r.whereValue);
    if (v === null) throw Error("NULL_PREDICATE");
    return dml(
      "UPDATE " +
        q(r.table) +
        " SET " +
        q(r.column) +
        "=" +
        literal(scalar(r.value)) +
        " WHERE " +
        q(r.whereColumn) +
        "=" +
        literal(v),
    );
  }
  if (r.kind === "delete-equal") {
    keys(["table", "column", "value"]);
    const v = scalar(r.value);
    if (v === null) throw Error("NULL_PREDICATE");
    return dml(
      "DELETE FROM " + q(r.table) + " WHERE " + q(r.column) + "=" + literal(v),
    );
  }
  if (r.kind === "truncate") {
    keys(["table"]);
    if (d.family === "sqlite") throw Error("TRUNCATE_UNSUPPORTED");
    return ddl("TRUNCATE TABLE " + q(r.table));
  }
  throw Error("UNSUPPORTED_RELATIONAL_OPERATION");
}
function compileCheck(value: unknown, d: Dialect): CompiledCheck {
  const r = record(
    value,
    ["id", "kind", "table", "expected"],
    [
      "column",
      "min",
      "max",
      "targetTable",
      "targetColumn",
      "columns",
      "targetColumns",
      "nulls",
      "aggregate",
      "precision",
      "value",
      "object",
      "keys",
      "fields",
      "expectedSha256",
      "constraint",
      "timeoutMs",
    ],
  );
  const tableName = (v: unknown) =>
    (d.schema ? d.quote(d.schema) + "." : "") + d.quote(name(v));
  const scope = d.schema
    ? literal(d.schema)
    : d.family === "postgresql"
      ? "current_schema()"
      : "DATABASE()";
  const id = name(r.id),
    table = tableName(r.table),
    expected = number(r.expected, -1000000000, 1000000000);
  const exact = (optional: string[]) =>
    record(value, ["id", "kind", "table", "expected", ...optional]);
  let sql: string;
  let bound: CompiledCheck["bound"];
  if (r.kind === "lock-contention") {
    exact(["column", "value", "timeoutMs"]);
    const col = d.quote(name(r.column)),
      key = number(r.value);
    const timeoutMs = number(r.timeoutMs, 100, 2000);
    if (expected !== 1 || (d.family !== "sqlite" && timeoutMs !== 1000))
      throw Error("INVALID_LOCK_PROBE");
    const where = table + " WHERE " + col + "=" + key;
    return {
      id,
      expected,
      sql: "SELECT COUNT(*) AS metric FROM " + where,
      lockProbe: {
        sql:
          d.family === "sqlite"
            ? "BEGIN IMMEDIATE;"
            : "SELECT " + col + " FROM " + where + " FOR UPDATE",
        holdSql:
          d.family === "sqlite"
            ? "BEGIN IMMEDIATE;"
            : "UPDATE " +
              table +
              " SET " +
              col +
              "=" +
              col +
              " WHERE " +
              col +
              "=" +
              key,
        timeoutMs,
      },
    };
  } else if (r.kind === "projection-digest") {
    exact(["keys", "fields", "expectedSha256"]);
    if (expected !== 0) throw Error("INVALID_CHECK_EXPECTATION");
    const compiled = compileProjection(
      d.family,
      name(r.table),
      r.keys,
      r.fields,
      r.expectedSha256,
      d.quote,
      d.schema,
    );
    return { id, expected, ...compiled };
  } else if (r.kind === "count") {
    exact([]);
    sql = "SELECT COUNT(*) AS metric FROM " + table;
  } else if (r.kind === "null-count") {
    exact(["column"]);
    sql =
      "SELECT COUNT(*) AS metric FROM " +
      table +
      " WHERE " +
      d.quote(name(r.column)) +
      " IS NULL";
  } else if (r.kind === "duplicate-count") {
    exact(["column"]);
    const col = d.quote(name(r.column));
    sql =
      "SELECT COUNT(*) AS metric FROM (SELECT " +
      col +
      " FROM " +
      table +
      " WHERE " +
      col +
      " IS NOT NULL GROUP BY " +
      col +
      " HAVING COUNT(*)>1) AS duplicates";
  } else if (r.kind === "tuple-duplicate-count") {
    exact(["columns", "nulls"]);
    const cols = names(r.columns, 8).map(d.quote);
    if (cols.length < 2 || (r.nulls !== "distinct" && r.nulls !== "equal"))
      throw Error("INVALID_TUPLE_CHECK");
    const group = cols.join(", ");
    const where =
      r.nulls === "distinct"
        ? " WHERE " + cols.map((col) => col + " IS NOT NULL").join(" AND ")
        : "";
    sql =
      "SELECT COUNT(*) AS metric FROM (SELECT " +
      group +
      " FROM " +
      table +
      where +
      " GROUP BY " +
      group +
      " HAVING COUNT(*)>1) AS duplicates";
  } else if (r.kind === "tuple-orphan-count") {
    exact(["columns", "targetTable", "targetColumns"]);
    const cols = names(r.columns, 8).map(d.quote),
      targetCols = names(r.targetColumns, 8).map(d.quote),
      target = tableName(r.targetTable);
    if (cols.length < 2 || cols.length !== targetCols.length)
      throw Error("INVALID_TUPLE_CHECK");
    // MATCH SIMPLE: a child key with any NULL component is not an orphan.
    const present = cols.map((col) => "child." + col + " IS NOT NULL"),
      matches = cols.map(
        (col, i) => "parent." + targetCols[i]! + "=child." + col,
      );
    sql =
      "SELECT COUNT(*) AS metric FROM " +
      table +
      " AS child WHERE " +
      present.join(" AND ") +
      " AND NOT EXISTS (SELECT 1 FROM " +
      target +
      " AS parent WHERE " +
      matches.join(" AND ") +
      ")";
  } else if (r.kind === "required-object") {
    if (r.object === "table") {
      exact(["object"]);
      const t = literal(name(r.table));
      sql =
        d.family === "sqlite"
          ? "SELECT COUNT(*) AS metric FROM sqlite_schema WHERE type='table' AND name=" +
            t
          : "SELECT COUNT(*) AS metric FROM information_schema.tables WHERE table_schema=" +
            scope +
            " AND table_type='BASE TABLE' AND table_name=" +
            t;
    } else if (r.object === "column") {
      exact(["object", "column"]);
      const t = literal(name(r.table)),
        col = literal(name(r.column));
      sql =
        d.family === "sqlite"
          ? "SELECT COUNT(*) AS metric FROM pragma_table_info(" +
            t +
            ") WHERE name=" +
            col
          : "SELECT COUNT(*) AS metric FROM information_schema.columns WHERE table_schema=" +
            scope +
            " AND table_name=" +
            t +
            " AND column_name=" +
            col;
    } else if (
      r.object === "unique-index" ||
      r.object === "primary-key" ||
      r.object === "foreign-key" ||
      r.object === "check-constraint"
    ) {
      const t = literal(name(r.table));
      if (r.object === "unique-index" && d.family === "sqlite") {
        exact(["object", "constraint"]);
        sql =
          "SELECT COUNT(*) AS metric FROM pragma_index_list(" +
          t +
          ") WHERE name=" +
          literal(name(r.constraint)) +
          ' AND "unique"=1 AND partial=0';
      } else if (r.object === "primary-key" && d.family === "sqlite") {
        exact(["object"]);
        sql =
          "SELECT CASE WHEN COUNT(*)>0 THEN 1 ELSE 0 END AS metric FROM pragma_table_info(" +
          t +
          ") WHERE pk>0";
      } else if (r.object === "check-constraint" && d.family === "sqlite") {
        exact(["object", "constraint"]);
        if (expected !== 0 && expected !== 1)
          throw Error("INVALID_CHECK_EXPECTATION");
        return {
          id,
          expected,
          sql: "SELECT sql FROM main.sqlite_schema WHERE type='table' AND name=?",
          sqliteCheckConstraint: {
            table: name(r.table),
            name: name(r.constraint),
          },
        };
      } else if (r.object === "foreign-key" && d.family === "sqlite") {
        exact(["object", "columns", "targetTable", "targetColumns"]);
        const cols = names(r.columns, 8),
          targetCols = names(r.targetColumns, 8);
        if (cols.length !== targetCols.length)
          throw Error("INVALID_TUPLE_CHECK");
        const target = literal(name(r.targetTable));
        const matches = cols.map(
          (col, i) =>
            "(seq=" +
            i +
            ' AND "from"=' +
            literal(col) +
            ' AND "to"=' +
            literal(targetCols[i]!) +
            ")",
        );
        sql =
          "SELECT CASE WHEN EXISTS(SELECT id FROM pragma_foreign_key_list(" +
          t +
          ") GROUP BY id HAVING COUNT(*)=" +
          cols.length +
          ' AND SUM(CASE WHEN "table"=' +
          target +
          " AND (" +
          matches.join(" OR ") +
          ") THEN 1 ELSE 0 END)=" +
          cols.length +
          ") THEN 1 ELSE 0 END AS metric";
      } else if (r.object === "unique-index" && d.family === "postgresql") {
        exact(["object", "constraint"]);
        sql =
          "SELECT COUNT(*) AS metric FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_class x ON x.oid=i.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname=" +
          scope +
          " AND t.relname=" +
          t +
          " AND x.relname=" +
          literal(name(r.constraint)) +
          " AND i.indisunique AND i.indisvalid AND i.indpred IS NULL";
      } else if (r.object === "unique-index") {
        exact(["object", "constraint"]);
        sql =
          "SELECT CASE WHEN EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=" +
          scope +
          " AND table_name=" +
          t +
          " AND index_name=" +
          literal(name(r.constraint)) +
          " AND non_unique=0) THEN 1 ELSE 0 END AS metric";
      } else {
        if (d.family === "sqlite") throw Error("UNSUPPORTED_REQUIRED_OBJECT");
        const type =
          r.object === "primary-key"
            ? "PRIMARY KEY"
            : r.object === "foreign-key"
              ? "FOREIGN KEY"
              : "CHECK";
        exact(["object", "constraint"]);
        sql =
          "SELECT COUNT(*) AS metric FROM information_schema.table_constraints WHERE table_schema=" +
          scope +
          " AND table_name=" +
          t +
          " AND constraint_type=" +
          literal(type) +
          " AND constraint_name=" +
          literal(
            r.object === "primary-key" &&
              (d.family === "mysql" || d.family === "mariadb") &&
              r.constraint === "PRIMARY"
              ? "PRIMARY"
              : name(r.constraint),
          );
      }
    } else throw Error("INVALID_REQUIRED_OBJECT");
    if (expected !== 0 && expected !== 1)
      throw Error("INVALID_CHECK_EXPECTATION");
    const parameters: NonNullable<CompiledCheck["bound"]>["parameters"] = [];
    const template = sql.replace(
      /\x27([a-z][a-z0-9_]{0,47})\x27/g,
      (_match, value: string) => {
        parameters.push({ type: "text", value });
        return "?";
      },
    );
    if (parameters.length) bound = { sql: template, parameters };
  } else if (r.kind === "exact-aggregate") {
    exact(["column", "aggregate", "precision", "value", "nulls"]);
    if (
      (r.aggregate !== "sum" &&
        r.aggregate !== "min" &&
        r.aggregate !== "max") ||
      (r.nulls !== "ignore" && r.nulls !== "reject") ||
      (r.precision !== "integer" &&
        r.precision !== "minor-units-2" &&
        r.precision !== "decimal-2") ||
      expected !== 0
    )
      throw Error("INVALID_EXACT_AGGREGATE");
    const col = d.quote(name(r.column));
    const native = r.precision === "decimal-2";
    if (native && d.family === "sqlite")
      throw Error("SQLITE_DECIMAL_UNSUPPORTED");
    const value = r.value;
    if (
      typeof value !== "string" ||
      !(
        native ? /^-?(?:0|[1-9]\d{0,11})\.\d{2}$/ : /^-?(?:0|[1-9]\d{0,14})$/
      ).test(value)
    )
      throw Error("INVALID_EXACT_AGGREGATE_VALUE");
    // Compare inside the database using exact native arithmetic. No float or
    // string coercion is accepted. NULL/empty/truncated observations stay unknown.
    const t = literal(name(r.table)),
      c = literal(name(r.column)),
      schema = scope;
    const typeGuard =
      d.family === "sqlite"
        ? "COUNT(*) FILTER (WHERE v IS NOT NULL AND typeof(v)<>'integer')=0"
        : "EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=" +
          schema +
          " AND table_name=" +
          t +
          " AND column_name=" +
          c +
          (native
            ? " AND data_type IN ('decimal','numeric') AND numeric_scale=2)"
            : " AND data_type IN ('bigint','integer','int','smallint','tinyint'))");
    const nullGuard = r.nulls === "reject" ? " AND COUNT(v)=COUNT(*)" : "";
    sql =
      "SELECT CASE WHEN COUNT(*)<=1024 AND COUNT(v)>0 AND " +
      typeGuard +
      nullGuard +
      " THEN CASE WHEN " +
      r.aggregate.toUpperCase() +
      "(v)=" +
      value +
      " THEN 0 ELSE 1 END ELSE NULL END AS metric FROM (SELECT " +
      col +
      " AS v FROM " +
      table +
      " LIMIT 1025) AS bounded";
    const template = sql.replace("(" + "v)=" + value + " THEN", "(v)=? THEN");
    if (template === sql) throw Error("M4_PARAMETER_TEMPLATE");
    bound = {
      sql: template,
      parameters: [{ type: native ? "decimal" : "integer", value }],
    };
  } else if (r.kind === "out-of-range") {
    exact(["column", "min", "max"]);
    const col = d.quote(name(r.column)),
      lo = number(r.min),
      hi = number(r.max);
    if (lo > hi) throw Error("INVALID_RANGE");
    sql =
      "SELECT COUNT(*) AS metric FROM " +
      table +
      " WHERE " +
      col +
      "<" +
      lo +
      " OR " +
      col +
      ">" +
      hi;
    bound = {
      sql:
        "SELECT COUNT(*) AS metric FROM " +
        table +
        " WHERE " +
        col +
        "<? OR " +
        col +
        ">?",
      parameters: [
        { type: "integer", value: String(lo) },
        { type: "integer", value: String(hi) },
      ],
    };
  } else if (r.kind === "sum") {
    exact(["column"]);
    sql =
      "SELECT COALESCE(SUM(" +
      d.quote(name(r.column)) +
      "),0) AS metric FROM " +
      table;
  } else if (r.kind === "orphan-count") {
    exact(["column", "targetTable", "targetColumn"]);
    const col = d.quote(name(r.column)),
      target = tableName(r.targetTable),
      targetCol = d.quote(name(r.targetColumn));
    sql =
      "SELECT COUNT(*) AS metric FROM " +
      table +
      " AS child WHERE child." +
      col +
      " IS NOT NULL AND NOT EXISTS (SELECT 1 FROM " +
      target +
      " AS parent WHERE parent." +
      targetCol +
      "=child." +
      col +
      ")";
  } else throw Error("UNSUPPORTED_RELATIONAL_CHECK");
  if (r.kind !== "sum" && expected < 0)
    throw Error("INVALID_CHECK_EXPECTATION");
  return { id, sql, expected, ...(bound ? { bound } : {}) };
}

// The workspace role has pg_catalog-only search_path. All user table names
// therefore resolve exclusively inside the fixed owned rehearsal schema.
export function compilePostgresInvariantChecks(
  input: unknown,
): CompiledCheck[] {
  const pg: Dialect = {
    family: "postgresql",
    schema: "persistivo_workspace",
    quote: sqliteQuote,
    type: mysqlType,
    tableSuffix: "",
    ddl: "transactional",
    dropIndex: (_table, index) => "DROP INDEX " + sqliteQuote(index),
  };
  const checks = list(input, 32, 1).map((v) => compileCheck(v, pg));
  if (new Set(checks.map((c) => c.id)).size !== checks.length)
    throw Error("DUPLICATE_CHECK_ID");
  return checks;
}
function nativeCommerce(
  fixture: ReturnType<typeof relationalCommerceFixture>,
  d: Dialect,
) {
  const native = d.family !== "sqlite";
  const decimal = (cents: number) =>
    (cents < 0 ? "-" : "") +
    Math.trunc(Math.abs(cents) / 100) +
    "." +
    String(Math.abs(cents) % 100).padStart(2, "0");
  const setup = fixture.setup
    .map((op) => {
      if (!native || (op.table !== "m3_orders" && op.table !== "m3_payments"))
        return op;
      if (op.kind === "create-table")
        return {
          ...op,
          columns: [
            ...op.columns,
            {
              name: "amount_decimal",
              type: "decimal",
              nullable: false,
              primary: false,
            },
          ],
        };
      if ("values" in op && Array.isArray(op.values)) {
        const at = (op.columns as string[]).indexOf("amount_cents");
        const cents = op.values[at];
        if (typeof cents !== "number" || !Number.isSafeInteger(cents))
          throw Error("COMMERCE_DECIMAL");
        return {
          ...op,
          columns: [...op.columns, "amount_decimal"],
          values: [...op.values, decimal(cents)],
        };
      }
      throw Error("COMMERCE_FIXTURE_OPERATION");
    })
    .map((op) => compileOperation(op, d));
  const checks = fixture.checks.map((c) => compileCheck(c, d));
  if (native)
    for (const table of ["m3_orders", "m3_payments"])
      checks.push({
        id: table + "_decimal",
        sql:
          "SELECT COUNT(*) AS metric FROM " +
          d.quote(table) +
          " WHERE " +
          d.quote("amount_decimal") +
          " * 100 <> " +
          d.quote("amount_cents"),
        expected: 0,
      });
  return {
    setup,
    checks,
    manifest: {
      ...fixture.manifest,
      nativePrecision: native ? "decimal-12-2" : "scaled-integer-2",
    },
  };
}
export function compilePostgresCommerceFixture(input: unknown) {
  const pg: Dialect = {
    family: "postgresql",
    quote: sqliteQuote,
    type: mysqlType,
    tableSuffix: "",
    ddl: "transactional",
    dropIndex: (_table, index) => "DROP INDEX " + sqliteQuote(index),
  };
  return nativeCommerce(relationalCommerceFixture(input), pg);
}
function commerceRejectionProbes(d: Dialect): CompiledRejection[] {
  const native = d.family !== "sqlite";
  const paymentColumns = [
    "id",
    "order_id",
    "amount_cents",
    ...(native ? ["amount_decimal"] : []),
  ];
  return [
    {
      id: "duplicate-primary",
      sql: compileOperation(
        { kind: "insert", table: "m3_tenants", columns: ["id"], values: [1] },
        d,
      ).sql,
      expectedCode: native ? "23000" : "1555",
      ...(native ? { engineCode: "1062" } : {}),
    },
    {
      id: "foreign-key",
      sql: compileOperation(
        {
          kind: "insert",
          table: "m3_payments",
          columns: paymentColumns,
          values: [999, 999, 0, ...(native ? ["0.00"] : [])],
        },
        d,
      ).sql,
      expectedCode: native ? "23000" : "787",
      ...(native ? { engineCode: "1452" } : {}),
    },
    {
      id: "not-null",
      sql: compileOperation(
        {
          kind: "insert",
          table: "m3_payments",
          columns: paymentColumns,
          values: [999, 1, null, ...(native ? ["0.00"] : [])],
        },
        d,
      ).sql,
      expectedCode: native ? "23000" : "1299",
      ...(native ? { engineCode: "1048" } : {}),
    },
  ];
}
export function compileRelationalPlan(input: unknown) {
  const r = record(
    input,
    [
      "schemaVersion",
      "engine",
      "version",
      "setup",
      "up",
      "down",
      "forward",
      "beforeChecks",
      "afterChecks",
    ],
    ["journalMode", "fixture", "m4"],
  );
  if (
    r.schemaVersion !== 1 ||
    !["mysql", "mariadb", "sqlite"].includes(String(r.engine)) ||
    typeof r.version !== "string" ||
    !/^\d{1,2}\.\d{1,3}\.\d{1,3}$/.test(r.version)
  )
    throw Error("INVALID_RELATIONAL_PLAN");
  const engine = r.engine as RelationalFamily,
    d = dialect(engine);
  if (
    r.journalMode !== undefined &&
    (engine !== "sqlite" ||
      (r.journalMode !== "wal" && r.journalMode !== "delete"))
  )
    throw Error("INVALID_JOURNAL_MODE");
  const journalMode =
    engine === "sqlite" ? (r.journalMode === "wal" ? "wal" : "delete") : null;
  const fixture =
    r.fixture === undefined
      ? undefined
      : nativeCommerce(relationalCommerceFixture(r.fixture), d);
  const compile = (v: unknown, min = 0) =>
    list(v, 64, min).map((x) => compileOperation(x, d));
  const checks = (v: unknown) => {
    const c = [
      ...(fixture?.checks ?? []),
      ...list(v, 32, fixture ? 0 : 1).map((x) => compileCheck(x, d)),
    ];
    if (!c.length || c.length > 32) throw Error("RELATIONAL_LIST_LIMIT");
    if (c.some((check) => check.lockProbe))
      throw Error("LOCK_PROBE_REQUIRES_CHECKPOINT");
    if (new Set(c.map((x) => x.id)).size !== c.length)
      throw Error("DUPLICATE_CHECK_ID");
    return c;
  };
  const setup = [
      ...(fixture?.setup ?? []),
      ...compile(r.setup, fixture ? 0 : 1),
    ],
    up = compile(r.up, 1),
    down = compile(r.down),
    forward = compile(r.forward);
  if (Boolean(down.length) !== Boolean(forward.length))
    throw Error("INCOMPLETE_RECOVERY_PLAN");
  if (
    setup.length > 64 ||
    setup.length + up.length + down.length + forward.length > 128
  )
    throw Error("RELATIONAL_STATEMENT_LIMIT");
  const beforeChecks = checks(r.beforeChecks),
    afterChecks = checks(r.afterChecks);
  const m4 =
    r.m4 === undefined
      ? undefined
      : compileM4Policy(
          r.m4,
          { setup, up, down, forward },
          (value) => compileCheck(value, d),
          { before: beforeChecks, after: afterChecks },
        );
  if (engine === "sqlite" && m4?.executionFault?.mode === "disconnect")
    throw Error("M4_SQLITE_EMBEDDED_NO_NETWORK_DISCONNECT");
  return {
    schemaVersion: 1 as const,
    engine,
    version: r.version,
    ...(m4 ? { m4 } : {}),
    journalMode,
    ...(fixture
      ? {
          fixture: fixture.manifest,
          rejectionProbes: commerceRejectionProbes(d),
        }
      : {}),
    setup,
    up,
    down,
    forward,
    beforeChecks,
    afterChecks,
    risks: [
      ...new Set(
        [...setup, ...up, ...down, ...forward].flatMap((step) => [
          ...(step.durability === "implicit-commit" ? ["IMPLICIT_COMMIT"] : []),
          ...(/^(drop-|rename-)/.test(step.operation) ? ["SCHEMA_CHANGE"] : []),
          ...(step.operation === "create-index"
            ? ["INDEX_LOCK_OR_CONSTRAINT_REJECTION"]
            : []),
          ...(["insert", "update", "delete", "backfill"].some((kind) =>
            step.operation.startsWith(kind),
          )
            ? ["DATA_CHANGE"]
            : []),
        ]),
      ),
    ].sort(),
    cleanupPolicy: "exact-owned-identity-only" as const,
    recoveryPolicy: "fresh-approval-no-replay" as const,
    policy: "typed-synthetic-v1" as const,
    source: "owned-synthetic-only" as const,
  };
}
export type RelationalPlan = ReturnType<typeof compileRelationalPlan>;
