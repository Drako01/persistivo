import { describeTypeShape } from "./type-transition.js";

export type Column = {
  name: string;
  ordinal: number;
  type: string;
  nullable: boolean;
  defaultPresent: boolean;
  defaultSha256?: string;
  collation?: { namespace: string; name: string };
  identity?: "always" | "by-default" | "none";
  generated?: boolean;
};
export type Constraint = {
  name: string;
  kind: "primary" | "unique" | "foreign" | "check";
  columns: string[];
  validated: boolean;
  deferrable?: boolean;
  initiallyDeferred?: boolean;
  references?: {
    namespace: string;
    table: string;
    columns: string[];
    onDelete?: ReferentialAction;
    onUpdate?: ReferentialAction;
    match?: "simple" | "full";
  };
};
export type ReferentialAction =
  | "no-action"
  | "restrict"
  | "cascade"
  | "set-null"
  | "set-default";
export type Index = {
  name: string;
  columns: string[];
  unique: boolean;
  valid: boolean;
  ready?: boolean;
  live?: boolean;
  nullsNotDistinct?: boolean;
  nullOrder?: ("first" | "last")[];
  method?: "btree" | "hash" | "gist" | "spgist" | "gin" | "brin";
  order?: ("asc" | "desc" | "not-applicable")[];
};
export type Table = {
  namespace: string;
  name: string;
  columns: Column[];
  constraints: Constraint[];
  indexes: Index[];
};
export type Snapshot = {
  schemaVersion: 1;
  engine: { family: "postgresql"; version: string };
  scope: string[];
  provenance: "declared-metadata";
  sourceSha256?: string;
  completeness: "partial";
  omissions: string[];
  tables: Table[];
};

const sort = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
function record(
  input: unknown,
  keys: string[],
  optional: string[] = [],
): Record<string, unknown> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    throw new Error("INVALID_RECORD");
  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (k) => !keys.includes(k) && !optional.includes(k),
    ) ||
    keys.some((k) => !Object.hasOwn(value, k))
  )
    throw new Error("INVALID_FIELDS");
  return value;
}
function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max)
    throw new Error("INVALID_LIST");
  return value;
}
function identifier(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    /[\x00-\x1f\x7f]/.test(value) ||
    new TextEncoder().encode(value).length > 63
  )
    throw new Error("INVALID_IDENTIFIER");
  return value;
}
function bool(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("INVALID_BOOLEAN");
  return value;
}
function names(value: unknown): string[] {
  const result = list(value, 256).map(identifier);
  if (new Set(result).size !== result.length)
    throw new Error("DUPLICATE_IDENTIFIER");
  return result;
}
function unique<T>(items: T[], key: (item: T) => string): T[] {
  const keys = items.map(key);
  if (new Set(keys).size !== keys.length) throw new Error("DUPLICATE_OBJECT");
  return items;
}
function enumeration<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T {
  if (typeof value !== "string" || !allowed.includes(value as T))
    throw new Error("INVALID_ENUM");
  return value as T;
}
function column(value: unknown): Column {
  const row = record(
    value,
    ["name", "ordinal", "type", "nullable", "defaultPresent"],
    ["collation", "identity", "generated", "defaultSha256"],
  );
  if (
    typeof row.ordinal !== "number" ||
    !Number.isInteger(row.ordinal) ||
    row.ordinal < 1 ||
    row.ordinal > 1600
  )
    throw new Error("INVALID_ORDINAL");
  // Only allow an explicit safe type descriptor, not a raw expression or SQL fragment.
  if (
    typeof row.type !== "string" ||
    (!/^[a-zA-Z_][a-zA-Z0-9_. ]{0,79}(?:\([0-9]{1,7}(?:, ?[0-9]{1,7})?\))?(?:\[\])?$/.test(
      row.type,
    ) &&
      !(
        /^(?:numeric|decimal)\(\d{1,4}, ?-\d{1,4}\)$/i.test(row.type) &&
        describeTypeShape("postgresql", row.type) !== null
      ))
  )
    throw new Error("INVALID_TYPE");
  const result: Column = {
    name: identifier(row.name),
    ordinal: row.ordinal,
    type: row.type,
    nullable: bool(row.nullable),
    defaultPresent: bool(row.defaultPresent),
  };
  if (Object.hasOwn(row, "defaultSha256")) {
    if (
      !result.defaultPresent ||
      typeof row.defaultSha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(row.defaultSha256)
    )
      throw Error("INVALID_DEFAULT_DIGEST");
    result.defaultSha256 = row.defaultSha256;
  }
  if (Object.hasOwn(row, "collation")) {
    const c = record(row.collation, ["namespace", "name"]);
    result.collation = {
      namespace: identifier(c.namespace),
      name: identifier(c.name),
    };
  }
  if (Object.hasOwn(row, "identity"))
    result.identity = enumeration(row.identity, [
      "always",
      "by-default",
      "none",
    ] as const);
  if (Object.hasOwn(row, "generated")) result.generated = bool(row.generated);
  return result;
}
function constraint(value: unknown): Constraint {
  const row = record(
    value,
    ["name", "kind", "columns", "validated"],
    ["references", "deferrable", "initiallyDeferred"],
  );
  const kind = row.kind;
  if (
    kind !== "primary" &&
    kind !== "unique" &&
    kind !== "foreign" &&
    kind !== "check"
  )
    throw new Error("INVALID_CONSTRAINT");
  const columns = names(row.columns);
  if (kind !== "check" && columns.length === 0)
    throw new Error("EMPTY_CONSTRAINT");
  const result: Constraint = {
    name: identifier(row.name),
    kind,
    columns,
    validated: bool(row.validated),
  };
  if (Object.hasOwn(row, "deferrable"))
    result.deferrable = bool(row.deferrable);
  if (kind === "check" && result.deferrable)
    throw Error("INVALID_DEFERRED_CONSTRAINT");
  if (Object.hasOwn(row, "initiallyDeferred")) {
    result.initiallyDeferred = bool(row.initiallyDeferred);
    if (result.initiallyDeferred && result.deferrable !== true)
      throw Error("INVALID_DEFERRED_CONSTRAINT");
  }
  if (kind === "foreign") {
    const ref = record(
      row.references,
      ["namespace", "table", "columns"],
      ["onDelete", "onUpdate", "match"],
    );
    const targetColumns = names(ref.columns);
    if (targetColumns.length !== columns.length)
      throw new Error("REFERENCE_ARITY");
    result.references = {
      namespace: identifier(ref.namespace),
      table: identifier(ref.table),
      columns: targetColumns,
    };
    const actions: readonly ReferentialAction[] = [
      "no-action",
      "restrict",
      "cascade",
      "set-null",
      "set-default",
    ];
    if (Object.hasOwn(ref, "onDelete"))
      result.references.onDelete = enumeration(ref.onDelete, actions);
    if (Object.hasOwn(ref, "onUpdate"))
      result.references.onUpdate = enumeration(ref.onUpdate, actions);
    if (Object.hasOwn(ref, "match"))
      result.references.match = enumeration(ref.match, [
        "simple",
        "full",
      ] as const);
  } else if (Object.hasOwn(row, "references"))
    throw new Error("UNEXPECTED_REFERENCE");
  return result;
}
function index(value: unknown): Index {
  const row = record(
    value,
    ["name", "columns", "unique", "valid"],
    ["method", "order", "ready", "live", "nullsNotDistinct", "nullOrder"],
  );
  const columns = names(row.columns);
  if (!columns.length) throw new Error("EMPTY_INDEX");
  const result: Index = {
    name: identifier(row.name),
    columns,
    unique: bool(row.unique),
    valid: bool(row.valid),
  };
  for (const field of ["ready", "live", "nullsNotDistinct"] as const)
    if (Object.hasOwn(row, field)) result[field] = bool(row[field]);
  if (result.nullsNotDistinct && !result.unique)
    throw Error("INVALID_INDEX_NULLS");
  if (Object.hasOwn(row, "method"))
    result.method = enumeration(row.method, [
      "btree",
      "hash",
      "gist",
      "spgist",
      "gin",
      "brin",
    ] as const);
  if (Object.hasOwn(row, "order")) {
    result.order = list(row.order, 256).map((v) =>
      enumeration(v, ["asc", "desc", "not-applicable"] as const),
    );
    if (result.order.length !== columns.length)
      throw new Error("INDEX_ORDER_ARITY");
  }
  if (Object.hasOwn(row, "nullOrder")) {
    result.nullOrder = list(row.nullOrder, 256).map((v) =>
      enumeration(v, ["first", "last"] as const),
    );
    if (result.method !== "btree" || result.nullOrder.length !== columns.length)
      throw Error("INVALID_INDEX_NULL_ORDER");
  }
  return result;
}
function table(value: unknown): Table {
  const row = record(value, [
    "namespace",
    "name",
    "columns",
    "constraints",
    "indexes",
  ]);
  const columns = unique(
    list(row.columns, 1600).map(column),
    (c) => c.name,
  ).sort((a, b) => a.ordinal - b.ordinal);
  unique(columns, (c) => String(c.ordinal));
  const constraints = unique(
    list(row.constraints, 256).map(constraint),
    (c) => c.name,
  ).sort((a, b) => sort(a.name, b.name));
  const indexes = unique(list(row.indexes, 256).map(index), (i) => i.name).sort(
    (a, b) => sort(a.name, b.name),
  );
  const known = new Set(columns.map((c) => c.name));
  if (
    [...constraints, ...indexes].some((item) =>
      item.columns.some((c) => !known.has(c)),
    )
  )
    throw new Error("UNKNOWN_COLUMN");
  return {
    namespace: identifier(row.namespace),
    name: identifier(row.name),
    columns,
    constraints,
    indexes,
  };
}

// Explicit offline metadata, not observed catalog evidence. No expressions, raw rows or credentials.
export function normalizeCatalog(input: unknown): Snapshot {
  const root = record(input, ["version", "scope", "tables"], ["sourceSha256"]);
  const sourceSha256 = root.sourceSha256;
  if (
    Object.hasOwn(root, "sourceSha256") &&
    (typeof sourceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(sourceSha256))
  )
    throw Error("INVALID_CATALOG_SOURCE_DIGEST");
  if (
    typeof root.version !== "string" ||
    !/^[0-9]{1,2}(?:\.[0-9]{1,3}){0,2}$/.test(root.version)
  )
    throw new Error("INVALID_VERSION");
  const scope = names(root.scope).sort(sort);
  if (!scope.length) throw new Error("EMPTY_SCOPE");
  const tables = unique(list(root.tables, 1000).map(table), (t) =>
    JSON.stringify([t.namespace, t.name]),
  ).sort((a, b) => sort(a.namespace, b.namespace) || sort(a.name, b.name));
  if (tables.some((t) => !scope.includes(t.namespace)))
    throw new Error("OUT_OF_SCOPE");
  let objects = 0;
  for (const t of tables)
    objects += 1 + t.columns.length + t.constraints.length + t.indexes.length;
  if (objects > 10000) throw new Error("CATALOG_LIMIT");
  return {
    schemaVersion: 1,
    engine: { family: "postgresql", version: root.version },
    scope,
    provenance: "declared-metadata",
    ...(typeof sourceSha256 === "string" ? { sourceSha256 } : {}),
    completeness: "partial",
    omissions: [
      "DEFAULT_EXPRESSIONS",
      "CHECK_EXPRESSIONS",
      "OPTIONAL_METADATA_MAY_BE_ABSENT",
      "INDEX_EXPRESSIONS",
      "INDEX_NULL_ORDER",
      "OTHER_OBJECT_KINDS",
      "LIVE_CATALOG_UNVERIFIED",
    ],
    tables,
  };
}
