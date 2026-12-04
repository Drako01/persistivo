import { inspectPostgres } from "./lexical.js";
export const workspaceSchema = "persistivo_workspace";
export const workspaceRole = "persistivo_workspace";
export const workspacePolicy = "postgres-workspace-subset-v5-segmented";
export const workspaceLimits = Object.freeze({
  statements: 100,
  columns: 32,
  tables: 32,
  statementBytes: 1024,
  files: 100,
  rows: 100,
});
function fail(): never {
  throw Error("WORKSPACE_SQL_UNSUPPORTED");
}
export type WorkspaceDecimal = { decimal: string };
export type WorkspaceValue = number | boolean | null | WorkspaceDecimal;
type Column = {
  name: string;
  type: string;
  notNull: boolean;
  primary: boolean;
  unique: boolean;
};
export type WorkspaceOperation =
  | { kind: "create-table"; table: string; columns: Column[] }
  | { kind: "add-column"; table: string; column: Column }
  | { kind: "drop-column"; table: string; column: string }
  | { kind: "rename-column"; table: string; column: string; next: string }
  | { kind: "set-not-null" | "drop-not-null"; table: string; column: string }
  | {
      kind: "create-index";
      table: string;
      name: string;
      columns: string[];
      unique: boolean;
      concurrent?: true;
    }
  | { kind: "drop-index"; name: string; concurrent?: true }
  | {
      kind: "insert-row";
      table: string;
      columns: string[];
      values: WorkspaceValue[];
    }
  | {
      kind: "backfill-null";
      table: string;
      column: string;
      value: WorkspaceValue;
    }
  | { kind: "drop-table"; table: string }
  | { kind: "delete-key"; table: string; key: string; id: number }
  | {
      kind: "update-key";
      table: string;
      key: string;
      id: number;
      column: string;
      value: WorkspaceValue;
    };
const reserved = new Set([
  "public",
  "information_schema",
  "postgres",
  "pg_catalog",
]);
function identifier(v: string) {
  if (
    !/^[a-z][a-z0-9_]{0,39}$/.test(v) ||
    v.startsWith("pg_") ||
    v.startsWith("persistivo_") ||
    reserved.has(v)
  )
    return fail();
  return v;
}
const quote = (n: string) => '"' + identifier(n) + '"';
const scoped = (n: string) => '"' + workspaceSchema + '".' + quote(n);
const baseTypes = new Set([
  "smallint",
  "integer",
  "bigint",
  "text",
  "boolean",
  "date",
  "uuid",
]);
class Parser {
  private i = 0;
  constructor(private readonly t: string[]) {}
  private take(s: string) {
    if (this.t[this.i] !== s) return false;
    this.i++;
    return true;
  }
  private need(s: string) {
    if (!this.take(s)) fail();
  }
  private id() {
    return identifier(this.t[this.i++] ?? "");
  }
  private number(max: number) {
    const v = this.t[this.i++] ?? "";
    if (!/^[1-9]\d{0,5}$/.test(v) || Number(v) > max) return fail();
    return Number(v);
  }
  private type() {
    const t = this.t[this.i++] ?? "";
    if (baseTypes.has(t)) return t;
    if (t === "numeric") {
      this.need("(");
      const precision = this.number(14);
      this.need(",");
      this.need("2");
      this.need(")");
      if (precision < 3) return fail();
      return "numeric(" + precision + ",2)";
    }
    if (t === "varchar") {
      this.need("(");
      const n = this.number(4096);
      this.need(")");
      return "varchar(" + n + ")";
    }
    return fail();
  }
  private column(): Column {
    const name = this.id(),
      type = this.type();
    const notNull = this.take("not");
    if (notNull) this.need("null");
    const primary = this.take("primary");
    if (primary) this.need("key");
    const unique = !primary && this.take("unique");
    return { name, type, notNull: notNull || primary, primary, unique };
  }
  private value(): WorkspaceValue {
    if (this.take("null")) return null;
    if (this.take("true")) return true;
    if (this.take("false")) return false;
    const negative = this.take("-"),
      raw = this.t[this.i++] ?? "";
    if (/^(?:0|[1-9]\d{0,11})\.\d{2}$/.test(raw))
      return { decimal: (negative && raw !== "0.00" ? "-" : "") + raw };
    if (!/^(0|[1-9]\d{0,8})$/.test(raw)) return fail();
    return Number(raw) * (negative ? -1 : 1) || 0;
  }
  private list() {
    this.need("(");
    const a = [this.id()];
    while (this.take(",")) {
      a.push(this.id());
      if (a.length > workspaceLimits.columns) fail();
    }
    this.need(")");
    if (new Set(a).size !== a.length) fail();
    return a;
  }
  parse(): WorkspaceOperation {
    let op: WorkspaceOperation;
    if (this.take("create")) {
      const unique = this.take("unique");
      if (this.take("table")) {
        if (unique) fail();
        const table = this.id();
        this.need("(");
        const columns = [this.column()];
        while (this.take(",")) {
          columns.push(this.column());
          if (columns.length > workspaceLimits.columns) fail();
        }
        this.need(")");
        if (
          new Set(columns.map((c) => c.name)).size !== columns.length ||
          columns.filter((c) => c.primary).length > 1
        )
          fail();
        op = { kind: "create-table", table, columns };
      } else {
        this.need("index");
        const concurrent = this.take("concurrently"),
          name = this.id();
        this.need("on");
        const table = this.id();
        op = {
          kind: "create-index",
          table,
          name,
          columns: this.list(),
          unique,
          ...(concurrent ? { concurrent: true as const } : {}),
        };
      }
    } else if (this.take("alter")) {
      this.need("table");
      const table = this.id();
      if (this.take("add")) {
        this.need("column");
        op = { kind: "add-column", table, column: this.column() };
      } else if (this.take("drop")) {
        this.need("column");
        op = { kind: "drop-column", table, column: this.id() };
      } else if (this.take("rename")) {
        this.need("column");
        const column = this.id();
        this.need("to");
        op = { kind: "rename-column", table, column, next: this.id() };
      } else {
        this.need("alter");
        this.need("column");
        const column = this.id();
        const kind = this.take("set")
          ? "set-not-null"
          : this.take("drop")
            ? "drop-not-null"
            : fail();
        this.need("not");
        this.need("null");
        op = { kind, table, column };
      }
    } else if (this.take("insert")) {
      this.need("into");
      const table = this.id(),
        columns = this.list();
      this.need("values");
      this.need("(");
      const values = [this.value()];
      while (this.take(",")) {
        values.push(this.value());
        if (values.length > workspaceLimits.columns) fail();
      }
      this.need(")");
      if (columns.length !== values.length) fail();
      op = { kind: "insert-row", table, columns, values };
    } else if (this.take("update")) {
      const table = this.id();
      this.need("set");
      const column = this.id();
      this.need("=");
      const value = this.value();
      this.need("where");
      const key = this.id();
      if (this.take("=")) {
        const id = this.value();
        if (typeof id !== "number" || key === column) return fail();
        op = { kind: "update-key", table, column, value, key, id };
      } else {
        if (value === null || key !== column) return fail();
        this.need("is");
        this.need("null");
        op = { kind: "backfill-null", table, column, value };
      }
    } else if (this.take("delete")) {
      this.need("from");
      const table = this.id();
      this.need("where");
      const key = this.id();
      this.need("=");
      const id = this.value();
      if (typeof id !== "number") return fail();
      op = { kind: "delete-key", table, key, id };
    } else if (this.take("drop")) {
      if (this.take("table")) op = { kind: "drop-table", table: this.id() };
      else {
        this.need("index");
        const concurrent = this.take("concurrently");
        op = {
          kind: "drop-index",
          name: this.id(),
          ...(concurrent ? { concurrent: true as const } : {}),
        };
      }
    } else return fail();
    this.need(";");
    if (this.i !== this.t.length) fail();
    return op;
  }
}
// Never execute original bytes. Lexical boundaries + closed grammar + reconstruction
// ensure all objects are confined to the explicitly owned schema.
export function parseWorkspaceStatement(raw: string) {
  if (
    !raw ||
    raw.length > workspaceLimits.statementBytes ||
    !/^[A-Za-z0-9_(),;=.\- \t\r\n]+$/.test(raw)
  )
    return fail();
  const lexical = inspectPostgres(raw);
  if (
    lexical.status !== "partial" ||
    lexical.spans.length !== 1 ||
    raw[lexical.spans[0]!.end - 1] !== ";"
  )
    return fail();
  const t = raw
    .toLowerCase()
    .match(/[a-z][a-z0-9_]*|\d+(?:\.\d{2})?|[(),;=\-]/g);
  if (!t || t.join("") !== raw.toLowerCase().replace(/\s/g, "")) return fail();
  return new Parser(t).parse();
}
export function isWorkspaceDecimal(value: unknown): value is WorkspaceDecimal {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    Object.hasOwn(value, "decimal") &&
    typeof (value as WorkspaceDecimal).decimal === "string" &&
    /^-?(?:0|[1-9]\d{0,11})\.\d{2}$/.test(
      (value as WorkspaceDecimal).decimal,
    ) &&
    (value as WorkspaceDecimal).decimal !== "-0.00"
  );
}
function valueSql(value: WorkspaceValue): string {
  if (value === null) return "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (isWorkspaceDecimal(value)) return value.decimal;
  if (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    Math.abs(value) <= 999999999
  )
    return String(value);
  return fail();
}
function columnSql(c: Column) {
  const validType =
    baseTypes.has(c.type) ||
    /^numeric\((?:[3-9]|1[0-4]),2\)$/.test(c.type) ||
    (/^varchar\([1-9]\d{0,3}\)$/.test(c.type) &&
      Number(c.type.slice(8, -1)) <= 4096);
  if (
    !validType ||
    typeof c.notNull !== "boolean" ||
    typeof c.primary !== "boolean" ||
    typeof c.unique !== "boolean" ||
    (c.primary && (!c.notNull || c.unique))
  )
    fail();
  return (
    quote(c.name) +
    " " +
    c.type +
    (c.notNull ? " NOT NULL" : "") +
    (c.primary ? " PRIMARY KEY" : c.unique ? " UNIQUE" : "")
  );
}
export function compileWorkspaceOperation(op: WorkspaceOperation): string {
  switch (op.kind) {
    case "create-table":
      return (
        "CREATE TABLE " +
        scoped(op.table) +
        " (" +
        op.columns.map(columnSql).join(", ") +
        ")"
      );
    case "add-column":
      return (
        "ALTER TABLE " +
        scoped(op.table) +
        " ADD COLUMN " +
        columnSql(op.column)
      );
    case "drop-column":
      return (
        "ALTER TABLE " +
        scoped(op.table) +
        " DROP COLUMN " +
        quote(op.column) +
        " RESTRICT"
      );
    case "rename-column":
      return (
        "ALTER TABLE " +
        scoped(op.table) +
        " RENAME COLUMN " +
        quote(op.column) +
        " TO " +
        quote(op.next)
      );
    case "set-not-null":
    case "drop-not-null":
      return (
        "ALTER TABLE " +
        scoped(op.table) +
        " ALTER COLUMN " +
        quote(op.column) +
        (op.kind === "set-not-null" ? " SET NOT NULL" : " DROP NOT NULL")
      );
    case "create-index":
      return (
        "CREATE " +
        (op.unique ? "UNIQUE " : "") +
        "INDEX " +
        (op.concurrent ? "CONCURRENTLY " : "") +
        quote(op.name) +
        " ON " +
        scoped(op.table) +
        " (" +
        op.columns.map(quote).join(", ") +
        ")"
      );
    case "drop-index":
      return (
        "DROP INDEX " +
        (op.concurrent ? "CONCURRENTLY " : "") +
        scoped(op.name) +
        " RESTRICT"
      );
    case "drop-table":
      return "DROP TABLE " + scoped(op.table) + " RESTRICT";
    case "delete-key":
      return (
        "DELETE FROM " +
        scoped(op.table) +
        " WHERE " +
        quote(op.key) +
        " = " +
        valueSql(op.id)
      );
    case "update-key":
      return (
        "UPDATE " +
        scoped(op.table) +
        " SET " +
        quote(op.column) +
        " = " +
        valueSql(op.value) +
        " WHERE " +
        quote(op.key) +
        " = " +
        valueSql(op.id)
      );
    case "insert-row":
      return (
        "INSERT INTO " +
        scoped(op.table) +
        " (" +
        op.columns.map(quote).join(", ") +
        ") VALUES (" +
        op.values.map(valueSql).join(", ") +
        ")"
      );
    case "backfill-null":
      if (op.value === null) return fail();
      return (
        "UPDATE " +
        scoped(op.table) +
        " SET " +
        quote(op.column) +
        " = " +
        valueSql(op.value) +
        " WHERE " +
        quote(op.column) +
        " IS NULL"
      );
    default:
      return fail();
  }
}
export function validateWorkspaceState(
  operations: readonly WorkspaceOperation[],
) {
  if (!operations.length || operations.length > workspaceLimits.statements)
    fail();
  const tables = new Map<string, Map<string, Column>>(),
    indexes = new Map<
      string,
      { table: string; columns: string[]; unique: boolean }
    >();
  const data = new Map<string, Map<string, WorkspaceValue>[]>();
  let rowCount = 0;
  const blocked = (): never => {
    throw Error("WORKSPACE_PRECONDITION_BLOCKED");
  };
  function valid(c: Column, v: WorkspaceValue) {
    if (v === null) return !c.notNull;
    if (c.type === "boolean") return typeof v === "boolean";
    if (c.type.startsWith("numeric("))
      return (
        isWorkspaceDecimal(v) &&
        v.decimal.replace(/^-/, "").replace(".", "").length <=
          Number(c.type.slice(8, -3))
      );
    return (
      typeof v === "number" &&
      Number.isSafeInteger(v) &&
      Math.abs(v) <= 999999999 &&
      (c.type === "integer" ||
        c.type === "bigint" ||
        (c.type === "smallint" && v >= -32768 && v <= 32767))
    );
  }
  function verifyUnique(rows: Map<string, WorkspaceValue>[], cols: string[]) {
    const seen = new Set<string>();
    for (const row of rows) {
      const values = cols.map((c) => row.get(c));
      if (values.some((v) => v === null)) continue;
      const key = JSON.stringify(values);
      if (seen.has(key)) blocked();
      seen.add(key);
    }
  }
  function verifyRows(
    name: string,
    table: Map<string, Column>,
    rows: Map<string, WorkspaceValue>[],
  ) {
    for (const c of table.values()) {
      for (const row of rows) {
        const v = row.get(c.name);
        if (v === undefined || !valid(c, v)) blocked();
      }
      if (c.primary || c.unique) verifyUnique(rows, [c.name]);
    }
    for (const i of indexes.values())
      if (i.table === name && i.unique) verifyUnique(rows, i.columns);
  }
  for (const op of operations) {
    if (op.kind === "create-table") {
      if (
        tables.has(op.table) ||
        indexes.has(op.table) ||
        tables.size >= workspaceLimits.tables
      )
        blocked();
      tables.set(op.table, new Map(op.columns.map((c) => [c.name, { ...c }])));
      data.set(op.table, []);
      continue;
    }
    if (op.kind === "drop-index") {
      if (!indexes.delete(op.name)) blocked();
      continue;
    }
    const table = tables.get(op.table),
      rows = data.get(op.table);
    if (!table || !rows) return blocked();
    if (op.kind === "drop-table") {
      if (
        rows.length ||
        [...indexes.values()].some((i) => i.table === op.table)
      )
        blocked();
      tables.delete(op.table);
      data.delete(op.table);
      continue;
    }
    if (op.kind === "delete-key" || op.kind === "update-key") {
      const key = table.get(op.key);
      if (!key?.primary || !valid(key, op.id) || typeof op.id !== "number")
        return blocked();
      const at = rows.findIndex((row) => row.get(op.key) === op.id);
      if (at < 0) return blocked();
      if (op.kind === "delete-key") {
        rows.splice(at, 1);
        rowCount--;
      } else {
        const col = table.get(op.column);
        if (!col || col.primary || !valid(col, op.value)) return blocked();
        rows[at]!.set(op.column, op.value);
      }
      verifyRows(op.table, table, rows);
      continue;
    }
    if (op.kind === "insert-row") {
      if (
        rowCount >= workspaceLimits.rows ||
        op.columns.length !== op.values.length ||
        new Set(op.columns).size !== op.columns.length ||
        op.columns.some((c) => !table.has(c))
      )
        blocked();
      const row = new Map<string, WorkspaceValue>(
        [...table.keys()].map((c) => [c, null]),
      );
      op.columns.forEach((c, i) => {
        const v = op.values[i];
        if (v === undefined) return blocked();
        row.set(c, v);
      });
      rows.push(row);
      rowCount++;
      verifyRows(op.table, table, rows);
      continue;
    }
    if (op.kind === "backfill-null") {
      const c = table.get(op.column);
      if (!c || op.value === null || !valid(c, op.value)) return blocked();
      for (const row of rows)
        if (row.get(op.column) === null) row.set(op.column, op.value);
      verifyRows(op.table, table, rows);
      continue;
    }
    if (op.kind === "create-index") {
      if (
        tables.has(op.name) ||
        indexes.has(op.name) ||
        op.columns.some((c) => !table.has(c))
      )
        blocked();
      indexes.set(op.name, {
        table: op.table,
        columns: [...op.columns],
        unique: op.unique,
      });
      verifyRows(op.table, table, rows);
      continue;
    }
    if (op.kind === "add-column") {
      if (
        table.has(op.column.name) ||
        table.size >= workspaceLimits.columns ||
        (op.column.primary && [...table.values()].some((c) => c.primary))
      )
        blocked();
      table.set(op.column.name, { ...op.column });
      for (const row of rows) row.set(op.column.name, null);
      verifyRows(op.table, table, rows);
      continue;
    }
    const col = table.get(op.column);
    if (!col) return blocked();
    if (op.kind === "drop-column") {
      if (
        col.primary ||
        col.unique ||
        table.size === 1 ||
        [...indexes.values()].some(
          (i) => i.table === op.table && i.columns.includes(op.column),
        )
      )
        blocked();
      table.delete(op.column);
      for (const row of rows) row.delete(op.column);
    } else if (op.kind === "rename-column") {
      if (table.has(op.next)) blocked();
      table.delete(op.column);
      table.set(op.next, { ...col, name: op.next });
      for (const row of rows) {
        const value = row.get(op.column);
        if (value === undefined) return blocked();
        row.delete(op.column);
        row.set(op.next, value);
      }
      for (const i of indexes.values())
        if (i.table === op.table)
          i.columns = i.columns.map((c) => (c === op.column ? op.next : c));
    } else {
      if (op.kind === "drop-not-null" && col.primary) blocked();
      col.notNull = op.kind === "set-not-null";
    }
    verifyRows(op.table, table, rows);
  }
  const model = [...tables]
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([table, cols]) => ({
      table,
      columns: [...cols.values()]
        .sort((a, b) => a.name.localeCompare(b.name, "en"))
        .map((c) => ({ ...c })),
    }));
  const schema = {
    tables: model,
    indexes: [...indexes]
      .sort(([a], [b]) => a.localeCompare(b, "en"))
      .map(([name, i]) => ({ name, ...i })),
  };
  const dataModel = model.map((t) => ({
    table: t.table,
    columns: t.columns.map((c) => c.name),
    ...(t.columns.some((c) => c.type.startsWith("numeric("))
      ? {
          decimalColumns: t.columns
            .filter((c) => c.type.startsWith("numeric("))
            .map((c) => c.name),
        }
      : {}),
    rows: data
      .get(t.table)!
      .map((row) => t.columns.map((c) => row.get(c.name)!))
      .sort((a, b) =>
        JSON.stringify(a) < JSON.stringify(b)
          ? -1
          : JSON.stringify(a) > JSON.stringify(b)
            ? 1
            : 0,
      ),
  }));
  return { schema, data: dataModel };
}
export function validateWorkspaceSequence(
  operations: readonly WorkspaceOperation[],
) {
  return validateWorkspaceState(operations).schema;
}
export type WorkspaceDataModel = ReturnType<
  typeof validateWorkspaceState
>["data"];
export function workspaceDataQuery(table: WorkspaceDataModel[number]) {
  if (
    !table.columns.length ||
    table.columns.length > workspaceLimits.columns ||
    new Set(table.columns).size !== table.columns.length
  )
    fail();
  // No unbounded result; detect overflow as a mismatch rather than truncate silently.
  return (
    "SELECT COALESCE(json_agg(r), '[]'::json) FROM (SELECT json_build_array(" +
    table.columns
      .map((c) =>
        table.decimalColumns?.includes(c)
          ? "CASE WHEN " +
            quote(c) +
            " IS NULL THEN NULL ELSE json_build_object(\x27decimal\x27, " +
            quote(c) +
            "::text) END"
          : quote(c),
      )
      .join(", ") +
    ") AS r FROM " +
    scoped(table.table) +
    " LIMIT " +
    (workspaceLimits.rows + 1) +
    ") AS bounded"
  );
}

// The only supported standalone DDL is the closed compiler's concurrent index subset.
export function workspaceNontransactional(sql: string) {
  return (
    /^CREATE (?:UNIQUE )?INDEX CONCURRENTLY "[a-z][a-z0-9_]{0,39}" ON "persistivo_workspace"\."[a-z][a-z0-9_]{0,39}" \("[a-z][a-z0-9_]{0,39}"(?:, "[a-z][a-z0-9_]{0,39}")*\)$/.test(
      sql,
    ) ||
    /^DROP INDEX CONCURRENTLY "persistivo_workspace"\."[a-z][a-z0-9_]{0,39}" RESTRICT$/.test(
      sql,
    )
  );
}
export function workspaceSchedule(statements: readonly string[]) {
  let open = false,
    mutations = 0,
    standalone = 0,
    groupStatements = 0,
    groups = 0;
  for (const sql of statements) {
    if (sql === "BEGIN") {
      if (open) fail();
      open = true;
      groups++;
      groupStatements = 0;
    } else if (sql === "COMMIT") {
      if (!open || !groupStatements) fail();
      open = false;
    } else if (workspaceNontransactional(sql)) {
      if (open) fail();
      standalone++;
      mutations++;
    } else {
      if (!open) fail();
      groupStatements++;
      mutations++;
    }
  }
  if (open || !mutations || statements.length > workspaceLimits.statements)
    fail();
  return standalone || groups > 1
    ? ("segmented" as const)
    : ("atomic" as const);
}
export function workspaceDurability(
  statements: readonly string[],
  completed: number,
  uncertain: boolean,
  failed = false,
) {
  const prefix = statements.slice(0, completed),
    next = statements[completed];
  const boundaries = prefix.filter(
    (s) => s === "COMMIT" || workspaceNontransactional(s),
  ).length;
  const uncertainBoundary =
    !!next &&
    ((uncertain && (next === "COMMIT" || workspaceNontransactional(next))) ||
      (failed && workspaceNontransactional(next)));
  return {
    durableBoundaries: boundaries,
    commitUncertain: uncertainBoundary,
    potentialPartialEffect:
      completed < statements.length && (boundaries > 0 || uncertainBoundary),
  };
}
