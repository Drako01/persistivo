import { createHash } from "node:crypto";
import { splitSqlServerBatches } from "./sqlserver-batches.js";

type Token = {
  kind: "word" | "identifier" | "literal" | "symbol" | "number";
  text: string;
  identity?: string;
  start: number;
  end: number;
};
function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0,
    offset = 0;
  const push = (kind: Token["kind"], text: string, identity?: string) => {
    if (tokens.length >= 100000) throw Error("TSQL_TOKEN_LIMIT");
    tokens.push(
      identity === undefined
        ? { kind, text, start: offset, end: i }
        : { kind, text, identity, start: offset, end: i },
    );
  };
  while (i < source.length) {
    offset = i;
    const c = source[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (source.startsWith("--", i)) {
      while (i < source.length && !/[\r\n]/.test(source[i]!)) i++;
      continue;
    }
    if (source.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < source.length && depth) {
        if (source.startsWith("/*", i)) {
          depth++;
          i += 2;
        } else if (source.startsWith("*/", i)) {
          depth--;
          i += 2;
        } else i++;
      }
      if (depth) throw Error("TSQL_UNTERMINATED_SOURCE");
      continue;
    }
    if (c === "'" || c === '"' || c === "[") {
      const close = c === "[" ? "]" : c;
      let closed = false;
      const start = ++i;
      while (i < source.length) {
        if (source[i++] === close) {
          if (source[i] === close) i++;
          else {
            closed = true;
            break;
          }
        }
      }
      if (!closed) throw Error("TSQL_UNTERMINATED_SOURCE");
      push(
        c === "'" ? "literal" : "identifier",
        "",
        c === "["
          ? source.slice(start, i - 1).replace(/\]\]/g, "]")
          : undefined,
      );
      continue;
    }
    if (/\d/.test(c)) {
      const start = i++;
      while (i < source.length && /\d/.test(source[i]!)) i++;
      push("number", source.slice(start, i));
      continue;
    }
    if (/[A-Za-z_@#]/.test(c)) {
      const start = i++;
      while (i < source.length && /[A-Za-z0-9_@$#]/.test(source[i]!)) i++;
      push(
        "word",
        source.slice(start, i).toUpperCase(),
        source.slice(start, i),
      );
      continue;
    }
    i++;
    push("symbol", c);
  }
  return tokens;
}

const blocked = new Set([
  "EXEC",
  "EXECUTE",
  "SP_EXECUTESQL",
  "OPENROWSET",
  "OPENDATASOURCE",
  "OPENQUERY",
  "BULK",
  "USE",
  "GRANT",
  "DENY",
  "REVOKE",
  "DBCC",
  "BACKUP",
  "RESTORE",
  "PROCEDURE",
  "PROC",
  "TRIGGER",
  "FUNCTION",
  "ASSEMBLY",
  "LOGIN",
  "EXTERNAL",
  "KILL",
  "SHUTDOWN",
  "MERGE",
]);
const types = new Set([
  "BIGINT",
  "INT",
  "SMALLINT",
  "TINYINT",
  "BIT",
  "DECIMAL",
  "NUMERIC",
  "MONEY",
  "SMALLMONEY",
  "FLOAT",
  "REAL",
  "DATE",
  "DATETIME",
  "DATETIME2",
  "DATETIMEOFFSET",
  "TIME",
  "CHAR",
  "VARCHAR",
  "NCHAR",
  "NVARCHAR",
  "BINARY",
  "VARBINARY",
  "UNIQUEIDENTIFIER",
  "XML",
  "ROWVERSION",
]);

function shape(tokens: readonly Token[], i: number) {
  const name = tokens[i]?.text ?? "";
  if (tokens[i]?.kind !== "word" || !types.has(name)) return null;
  let next = i + 1;
  const parameters: number[] = [];
  let max = false;
  if (tokens[next]?.text === "(") {
    next++;
    if (tokens[next]?.text === "MAX") {
      max = true;
      next++;
    } else {
      while (tokens[next]?.kind === "number" && parameters.length < 2) {
        const n = Number(tokens[next]!.text);
        if (!Number.isSafeInteger(n) || n < 0 || n > 8000) return null;
        parameters.push(n);
        next++;
        if (tokens[next]?.text !== ",") break;
        next++;
        if (tokens[next]?.kind !== "number") return null;
      }
    }
    if (tokens[next]?.text !== ")" || (!max && !parameters.length)) return null;
    next++;
  }
  if (max && !["VARCHAR", "NVARCHAR", "VARBINARY"].includes(name)) return null;
  if (
    ["DECIMAL", "NUMERIC"].includes(name) &&
    parameters.length &&
    (parameters[0]! < 1 ||
      parameters[0]! > 38 ||
      (parameters[1] ?? 0) > parameters[0]!)
  )
    return null;
  if (
    ["CHAR", "VARCHAR", "NCHAR", "NVARCHAR", "BINARY", "VARBINARY"].includes(
      name,
    ) &&
    parameters.length &&
    (parameters.length !== 1 ||
      parameters[0]! < 1 ||
      parameters[0]! > (name.startsWith("N") ? 4000 : 8000))
  )
    return null;
  if (
    ["DATETIME2", "DATETIMEOFFSET", "TIME"].includes(name) &&
    parameters.length &&
    (parameters.length !== 1 || parameters[0]! > 7)
  )
    return null;
  if (
    parameters.length &&
    ![
      "DECIMAL",
      "NUMERIC",
      "CHAR",
      "VARCHAR",
      "NCHAR",
      "NVARCHAR",
      "BINARY",
      "VARBINARY",
      "DATETIME2",
      "DATETIMEOFFSET",
      "TIME",
      "FLOAT",
    ].includes(name)
  )
    return null;
  if (
    name === "FLOAT" &&
    parameters.length &&
    (parameters.length !== 1 || parameters[0]! < 1 || parameters[0]! > 53)
  )
    return null;
  return { name, parameters, max, next };
}
// Grammar keywords cannot stand in for unquoted identifiers in this subset.
const syntaxWords = new Set([
  "ADD",
  "ALL",
  "ALTER",
  "AND",
  "AS",
  "ASC",
  "BEGIN",
  "BETWEEN",
  "BY",
  "CASCADE",
  "CHECK",
  "CLUSTERED",
  "COLUMN",
  "COMMIT",
  "CONSTRAINT",
  "CREATE",
  "DEFAULT",
  "DELETE",
  "DESC",
  "DISTINCT",
  "DROP",
  "EXISTS",
  "FOREIGN",
  "FROM",
  "GROUP",
  "HAVING",
  "IDENTITY",
  "IN",
  "INDEX",
  "INSERT",
  "INTO",
  "IS",
  "JOIN",
  "KEY",
  "LIKE",
  "NONCLUSTERED",
  "NOT",
  "NULL",
  "ON",
  "OR",
  "ORDER",
  "PRIMARY",
  "REFERENCES",
  "ROLLBACK",
  "SAVE",
  "SELECT",
  "SET",
  "TABLE",
  "TOP",
  "TRAN",
  "TRANSACTION",
  "TRUNCATE",
  "UNION",
  "UNIQUE",
  "UPDATE",
  "VALUES",
  "WHERE",
  "WITH",
]);
function identifier(tokens: readonly Token[], i: number) {
  const token = tokens[i];
  return (
    !!token?.identity &&
    token.identity.length <= 128 &&
    ((token.kind === "word" &&
      !syntaxWords.has(token.text) &&
      !token.text.startsWith("@") &&
      !token.text.startsWith("#")) ||
      token.kind === "identifier")
  );
}
function qualified(tokens: readonly Token[], i: number) {
  if (!identifier(tokens, i)) return -1;
  let next = i + 1;
  if (tokens[next]?.text === ".") {
    if (!identifier(tokens, next + 1)) return -1;
    next += 2;
  }
  return tokens[next]?.text === "." ? -1 : next;
}
function splitColumns(tokens: readonly Token[], start: number) {
  if (tokens[start]?.text !== "(") return null;
  const parts: Token[][] = [];
  let depth = 1,
    begin = start + 1;
  for (let i = begin; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.kind !== "symbol") continue;
    if (token.text === "(") depth++;
    else if (token.text === ")") {
      if (--depth === 0) {
        if (i === begin || i !== tokens.length - 1) return null;
        parts.push(tokens.slice(begin, i));
        return parts.length <= 1000 ? parts : null;
      }
    } else if (token.text === "," && depth === 1) {
      if (i === begin) return null;
      parts.push(tokens.slice(begin, i));
      begin = i + 1;
      if (parts.length > 1000) return null;
    }
  }
  return null;
}
type IndexProjection = {
  unique: boolean;
  clustering: "clustered" | "nonclustered" | "unspecified";
  keys: ("ASC" | "DESC")[];
  included: number;
  online: "on" | "off" | "unspecified";
};
type ConstraintProjection = {
  kind: "primary-key" | "foreign-key" | "unique" | "check";
  columns: number | null;
  referencedColumns: number | null;
  onDelete:
    | "NO ACTION"
    | "CASCADE"
    | "SET NULL"
    | "SET DEFAULT"
    | "unspecified";
  onUpdate:
    | "NO ACTION"
    | "CASCADE"
    | "SET NULL"
    | "SET DEFAULT"
    | "unspecified";
};
function keyList(tokens: readonly Token[], start: number, directions: boolean) {
  if (tokens[start]?.text !== "(") return null;
  const keys: ("ASC" | "DESC")[] = [];
  const identities = new Set<string>();
  let i = start + 1;
  for (;;) {
    if (!identifier(tokens, i) || keys.length >= 32) return null;
    const identity = tokens[i]?.identity?.toUpperCase();
    if (!identity || identities.has(identity)) return null;
    identities.add(identity);
    i++;
    let order: "ASC" | "DESC" = "ASC";
    if (directions && ["ASC", "DESC"].includes(tokens[i]?.text ?? ""))
      order = tokens[i++]!.text as "ASC" | "DESC";
    keys.push(order);
    if (tokens[i]?.text === ")") return { keys, identities, next: i + 1 };
    if (tokens[i++]?.text !== ",") return null;
  }
}
function indexProjection(tokens: readonly Token[]): IndexProjection | null {
  let i = 1;
  const unique = tokens[i]?.text === "UNIQUE";
  if (unique) i++;
  let clustering: IndexProjection["clustering"] = "unspecified";
  if (tokens[i]?.text === "CLUSTERED" || tokens[i]?.text === "NONCLUSTERED")
    clustering =
      tokens[i++]!.text === "CLUSTERED" ? "clustered" : "nonclustered";
  if (
    tokens[i++]?.text !== "INDEX" ||
    !identifier(tokens, i++) ||
    tokens[i++]?.text !== "ON"
  )
    return null;
  i = qualified(tokens, i);
  if (i < 0) return null;
  const columns = keyList(tokens, i, true);
  if (!columns) return null;
  i = columns.next;
  let included = 0;
  if (tokens[i]?.text === "INCLUDE") {
    const extra = keyList(tokens, i + 1, false);
    if (
      !extra ||
      [...extra.identities].some((id) => columns.identities.has(id))
    )
      return null;
    included = extra.keys.length;
    i = extra.next;
  }
  let online: IndexProjection["online"] = "unspecified";
  if (tokens[i]?.text === "WITH") {
    if (
      tokens[i + 1]?.text !== "(" ||
      tokens[i + 2]?.text !== "ONLINE" ||
      tokens[i + 3]?.text !== "=" ||
      !["ON", "OFF"].includes(tokens[i + 4]?.text ?? "") ||
      tokens[i + 5]?.text !== ")"
    )
      return null;
    online = tokens[i + 4]!.text === "ON" ? "on" : "off";
    i += 6;
  }
  if (i !== tokens.length) return null;
  return { unique, clustering, keys: columns.keys, included, online };
}
function tableConstraint(
  tokens: readonly Token[],
): ConstraintProjection | null {
  let i = 0;
  if (tokens[i]?.text === "CONSTRAINT") {
    if (!identifier(tokens, ++i)) return null;
    i++;
  }
  const head = tokens[i++]?.text;
  const kind =
    head === "PRIMARY"
      ? "primary-key"
      : head === "FOREIGN"
        ? "foreign-key"
        : head === "UNIQUE"
          ? "unique"
          : head === "CHECK"
            ? "check"
            : null;
  if (!kind) return null;
  const result: ConstraintProjection = {
    kind,
    columns: null,
    referencedColumns: null,
    onDelete: "unspecified",
    onUpdate: "unspecified",
  };
  if (kind === "check") {
    if (
      tokens[i]?.text !== "(" ||
      groupEnd(tokens, i) !== tokens.length ||
      tokens.length - i < 3
    )
      return null;
    return result;
  }
  if (
    (kind === "primary-key" || kind === "foreign-key") &&
    tokens[i++]?.text !== "KEY"
  )
    return null;
  if (
    kind !== "foreign-key" &&
    ["CLUSTERED", "NONCLUSTERED"].includes(tokens[i]?.text ?? "")
  )
    i++;
  const keys = keyList(tokens, i, kind !== "foreign-key");
  if (!keys) return null;
  result.columns = keys.keys.length;
  i = keys.next;
  if (kind === "foreign-key") {
    if (tokens[i++]?.text !== "REFERENCES") return null;
    i = qualified(tokens, i);
    if (i < 0) return null;
    const ref = keyList(tokens, i, false);
    if (!ref || ref.keys.length !== result.columns) return null;
    result.referencedColumns = ref.keys.length;
    i = ref.next;
    while (tokens[i]?.text === "ON") {
      const operation = tokens[i + 1]?.text;
      const field =
        operation === "DELETE"
          ? "onDelete"
          : operation === "UPDATE"
            ? "onUpdate"
            : null;
      if (!field || result[field] !== "unspecified") return null;
      i += 2;
      if (tokens[i]?.text === "CASCADE") {
        result[field] = "CASCADE";
        i++;
      } else {
        const action = tokens[i]?.text + " " + tokens[i + 1]?.text;
        if (
          action !== "NO ACTION" &&
          action !== "SET NULL" &&
          action !== "SET DEFAULT"
        )
          return null;
        result[field] = action;
        i += 2;
      }
    }
  }
  return i === tokens.length ? result : null;
}
type ColumnProjection = {
  type: string;
  parameters: number[];
  max: boolean;
  nullable: "yes" | "no" | "unspecified";
  constraints: string[];
};
function groupEnd(tokens: readonly Token[], start: number) {
  if (tokens[start]?.text !== "(") return -1;
  let depth = 0;
  for (let i = start; i < tokens.length; i++) {
    if (tokens[i]?.text === "(") depth++;
    if (tokens[i]?.text === ")" && --depth === 0) return i + 1;
  }
  return -1;
}
function columnProjection(tokens: readonly Token[]): ColumnProjection | null {
  if (!identifier(tokens, 0)) return null;
  const type = shape(tokens, 1);
  if (!type) return null;
  let i = type.next,
    nullable: ColumnProjection["nullable"] = "unspecified";
  const constraints: string[] = [];
  while (i < tokens.length) {
    let word = tokens[i]?.text;
    if (word === "CONSTRAINT") {
      if (!identifier(tokens, i + 1)) return null;
      i += 2;
      word = tokens[i]?.text;
      if (
        !["PRIMARY", "UNIQUE", "DEFAULT", "CHECK", "REFERENCES"].includes(
          word ?? "",
        )
      )
        return null;
    }
    if (word === "NULL" || word === "NOT") {
      if (nullable !== "unspecified") return null;
      if (word === "NOT" && tokens[i + 1]?.text !== "NULL") return null;
      nullable = word === "NULL" ? "yes" : "no";
      i += word === "NULL" ? 1 : 2;
      continue;
    }
    if (!word || constraints.includes(word)) return null;
    if (word === "PRIMARY") {
      if (tokens[i + 1]?.text !== "KEY") return null;
      i += 2;
      if (["CLUSTERED", "NONCLUSTERED"].includes(tokens[i]?.text ?? "")) i++;
    } else if (word === "UNIQUE") {
      i++;
      if (["CLUSTERED", "NONCLUSTERED"].includes(tokens[i]?.text ?? "")) i++;
    } else if (word === "IDENTITY") {
      i++;
      if (tokens[i]?.text === "(") {
        const integer = () => {
          if (["+", "-"].includes(tokens[i]?.text ?? "")) i++;
          return tokens[i++]?.kind === "number";
        };
        i++;
        if (
          !integer() ||
          tokens[i++]?.text !== "," ||
          !integer() ||
          tokens[i++]?.text !== ")"
        )
          return null;
      }
    } else if (word === "CHECK" || word === "DEFAULT") {
      i++;
      if (tokens[i]?.text === "(") {
        const end = groupEnd(tokens, i);
        if (end <= i + 2) return null;
        i = end;
      } else if (word === "DEFAULT") {
        if (tokens[i]?.text === "N" && tokens[i + 1]?.kind === "literal") i++;
        if (
          !["number", "literal"].includes(tokens[i]?.kind ?? "") &&
          tokens[i]?.text !== "NULL"
        )
          return null;
        i++;
      } else return null;
    } else if (word === "REFERENCES") {
      i = qualified(tokens, i + 1);
      if (i < 0) return null;
      const ref = keyList(tokens, i, false);
      if (!ref || ref.keys.length !== 1) return null;
      i = ref.next;
      // Inline referential actions are deliberately not inferred.
    } else return null;
    constraints.push(word);
  }
  if (nullable === "yes" && constraints.includes("PRIMARY")) return null;
  return {
    type: type.name,
    parameters: type.parameters,
    max: type.max,
    nullable,
    constraints,
  };
}
type ScalarKind = "integer" | "decimal" | "string" | "null";
type PredicateKind = "none" | "equality" | "is-null" | "is-not-null";
type DmlProjection = {
  operation: "insert" | "update" | "delete" | "select";
  columns: number | null;
  rows: number | null;
  predicate: PredicateKind;
  valueKinds: ScalarKind[];
};

/** A bounded literal-only observation. No identifiers or values are returned,
 * no expressions, aliases, joins, variables, functions or native execution. */
function dmlProjection(
  tokens: readonly Token[],
  operation: DmlProjection["operation"],
): DmlProjection | null {
  const valueKinds = new Set<ScalarKind>();
  let i = 1;
  let columns: number | null = null,
    rows: number | null = null;
  let predicate: PredicateKind = "none";
  const word = (index: number, value: string) =>
    tokens[index]?.kind === "word" && tokens[index]?.text === value;
  const symbol = (index: number, value: string) =>
    tokens[index]?.kind === "symbol" && tokens[index]?.text === value;
  const column = () => {
    if (!identifier(tokens, i) || !tokens[i]?.identity) return null;
    return tokens[i++]!.identity!.toUpperCase();
  };
  const target = () => {
    const end = qualified(tokens, i);
    // Explicit schema/table only; default schema and quoted-identifier modes
    // are deliberately not inferred.
    if (end !== i + 3 || !tokens[i]?.identity || !tokens[i + 2]?.identity)
      return false;
    i = end;
    return true;
  };
  const scalar = () => {
    if (word(i, "NULL")) {
      i++;
      valueKinds.add("null");
      return true;
    }
    if (word(i, "N") && tokens[i + 1]?.kind === "literal") i++;
    if (tokens[i]?.kind === "literal") {
      i++;
      valueKinds.add("string");
      return true;
    }
    if (symbol(i, "+") || symbol(i, "-")) i++;
    if (tokens[i]?.kind !== "number") return false;
    i++;
    if (symbol(i, ".")) {
      if (tokens[i + 1]?.kind !== "number") return false;
      i += 2;
      valueKinds.add("decimal");
    } else valueKinds.add("integer");
    return true;
  };
  const where = () => {
    if (i === tokens.length) return true;
    if (!word(i++, "WHERE") || !column()) return false;
    if (symbol(i, "=")) {
      i++;
      // NULL comparison semantics depend on session settings; do not infer.
      if (word(i, "NULL") || !scalar()) return false;
      predicate = "equality";
    } else if (word(i, "IS")) {
      i++;
      const not = word(i, "NOT");
      if (not) i++;
      if (!word(i++, "NULL")) return false;
      predicate = not ? "is-not-null" : "is-null";
    } else return false;
    return i === tokens.length;
  };
  if (operation === "insert") {
    if (word(i, "INTO")) i++;
    if (!target()) return null;
    const names = keyList(tokens, i, false);
    if (!names) return null;
    columns = names.keys.length;
    i = names.next;
    if (!word(i++, "VALUES")) return null;
    rows = 0;
    do {
      if (!symbol(i++, "(") || ++rows > 1000) return null;
      for (let n = 0; n < columns; n++) {
        if (n > 0 && !symbol(i++, ",")) return null;
        if (!scalar()) return null;
      }
      if (!symbol(i++, ")")) return null;
      if (!symbol(i, ",")) break;
      i++;
    } while (i < tokens.length);
    // A trailing separator is not an additional valid row.
    if (i !== tokens.length || !symbol(i - 1, ")")) return null;
  } else if (operation === "update") {
    if (!target() || !word(i++, "SET")) return null;
    const assigned = new Set<string>();
    for (;;) {
      const name = column();
      if (
        !name ||
        assigned.has(name) ||
        assigned.size >= 32 ||
        !symbol(i++, "=") ||
        !scalar()
      )
        return null;
      assigned.add(name);
      if (!symbol(i, ",")) break;
      i++;
    }
    columns = assigned.size;
    if (!where()) return null;
  } else if (operation === "delete") {
    if (!word(i++, "FROM") || !target() || !where()) return null;
  } else {
    if (symbol(i, "*")) i++;
    else {
      const selected = new Set<string>();
      for (;;) {
        const name = column();
        if (!name || selected.has(name) || selected.size >= 32) return null;
        selected.add(name);
        if (!symbol(i, ",")) break;
        i++;
      }
      columns = selected.size;
    }
    if (!word(i++, "FROM") || !target() || !where()) return null;
  }
  return {
    operation,
    columns,
    rows,
    predicate,
    valueKinds: [...valueKinds].sort(),
  };
}

/** Exact, bounded DROP TABLE target list. Unqualified names remain unresolved
 * in dependency review; malformed lists never produce a partial deletion. */
function dropTableTargets(tokens: readonly Token[]): number[] | null {
  let i = 2;
  if (tokens[i]?.text === "IF" && tokens[i + 1]?.text === "EXISTS") i += 2;
  const targets: number[] = [];
  for (;;) {
    const next = qualified(tokens, i);
    if (next < 0 || targets.length >= 100) return null;
    targets.push(i);
    if (next === tokens.length) return targets;
    if (tokens[next]?.text !== ",") return null;
    i = next + 1;
  }
}

function classify(tokens: readonly Token[]) {
  const words = tokens.map((t) => (t.kind === "word" ? t.text : ""));
  const has = (word: string) => words.includes(word);
  const head = words[0],
    second = words[1];
  const features = [
    "PRIMARY",
    "FOREIGN",
    "UNIQUE",
    "CHECK",
    "DEFAULT",
    "IDENTITY",
    "REFERENCES",
    "NULL",
    "ONLINE",
    "TRANSACTION",
  ].filter(has);
  const declaredTypes = [...new Set(words.filter((w) => types.has(w)))].sort();
  const base = { features, declaredTypes };
  if (
    words.some(
      (w) => blocked.has(w) || w.startsWith("XP_") || w.startsWith("#"),
    ) ||
    words.some(
      (w, i) =>
        [
          "IF",
          "WHILE",
          "CURSOR",
          "TRY",
          "CATCH",
          "GOTO",
          "WAITFOR",
          "RAISERROR",
          "THROW",
          "OUTPUT",
          "OPENXML",
          "OPENJSON",
          "BULK",
        ].includes(w) &&
        !(
          w === "IF" &&
          i === 2 &&
          head === "DROP" &&
          second === "TABLE" &&
          words[3] === "EXISTS" &&
          dropTableTargets(tokens) !== null
        ),
    )
  )
    return {
      kind: "unsupported",
      risk: "unknown",
      ...base,
      semantic: "unsupported",
      columns: [],
      references: 0,
      transaction: "unknown",
      savepointSha256: null as string | null,
      tableConstraints: [] as ConstraintProjection[],
      index: null as IndexProjection | null,
      dml: null as DmlProjection | null,
    };
  let kind = "unknown",
    risk = "unknown",
    semantic = "lexical-only";
  const columns: ColumnProjection[] = [];
  let references = 0;
  const tableConstraints: ConstraintProjection[] = [];
  let index: IndexProjection | null = null;
  let dml: DmlProjection | null = null;
  if (head === "CREATE" && second === "TABLE") {
    kind = "create-table";
    risk = "schema-change";
    const next = qualified(tokens, 2);
    const parts = next < 0 ? null : splitColumns(tokens, next);
    if (parts) {
      let valid = true;
      const columnNames = new Set<string>();
      for (const part of parts) {
        let pos = 0;
        if (part[pos]?.text === "CONSTRAINT") {
          if (!identifier(part, 1)) {
            valid = false;
            break;
          }
          pos = 2;
        }
        if (
          ["PRIMARY", "FOREIGN", "UNIQUE", "CHECK"].includes(
            part[pos]?.text ?? "",
          )
        ) {
          const constraint = tableConstraint(part);
          if (!constraint) {
            valid = false;
            break;
          }
          tableConstraints.push(constraint);
          const refs = part.filter(
            (t) => t.kind === "word" && t.text === "REFERENCES",
          ).length;
          references += refs;
          continue;
        }
        if (pos !== 0) {
          valid = false;
          break;
        }
        const column = columnProjection(part);
        const identity = part[0]?.identity?.toUpperCase();
        if (!column || !identity || columnNames.has(identity)) {
          valid = false;
          break;
        }
        columnNames.add(identity);
        references += column.constraints.includes("REFERENCES") ? 1 : 0;
        columns.push(column);
      }
      const primaryKeys =
        columns.filter((c) => c.constraints.includes("PRIMARY")).length +
        tableConstraints.filter((c) => c.kind === "primary-key").length;
      if (valid && columns.length && primaryKeys <= 1)
        semantic = "typed-column-projection";
      else {
        columns.length = 0;
        tableConstraints.length = 0;
        references = 0;
      }
    }
  } else if (head === "CREATE" && words.slice(1, 4).includes("INDEX")) {
    kind = "create-index";
    risk = "schema-change";
    index = indexProjection(tokens);
    if (index) semantic = "typed-index-projection";
  } else if (head === "ALTER" && second === "TABLE") {
    kind = "alter-table";
    const next = qualified(tokens, 2),
      verb = next >= 0 ? words[next] : undefined;
    risk =
      verb === "ADD"
        ? "schema-change"
        : verb === "DROP" || verb === "ALTER"
          ? "potentially-destructive"
          : "unknown";
    if (next >= 0 && verb === "ADD") {
      const constraint = tableConstraint(tokens.slice(next + 1));
      if (constraint) {
        tableConstraints.push(constraint);
        semantic = "typed-constraint-projection";
        references = constraint.kind === "foreign-key" ? 1 : 0;
      } else {
        const column = columnProjection(tokens.slice(next + 1));
        if (column) {
          columns.push(column);
          semantic = "typed-column-projection";
          references = column.constraints.includes("REFERENCES") ? 1 : 0;
        }
      }
    }
    if (
      next >= 0 &&
      verb === "ALTER" &&
      words[next + 1] === "COLUMN" &&
      identifier(tokens, next + 2)
    ) {
      const type = shape(tokens, next + 3);
      if (type) {
        const tail = words.slice(type.next),
          nullable =
            tail.join(" ") === "NOT NULL"
              ? "no"
              : tail.join(" ") === "NULL"
                ? "yes"
                : "unspecified";
        if (tail.length === 0 || nullable !== "unspecified") {
          columns.push({
            type: type.name,
            parameters: type.parameters,
            max: type.max,
            nullable,
            constraints: [],
          });
          semantic = "typed-column-projection";
        }
      }
    }
  } else if (
    (head === "DROP" && ["TABLE", "INDEX"].includes(second ?? "")) ||
    (head === "TRUNCATE" && second === "TABLE")
  ) {
    kind =
      head === "TRUNCATE"
        ? "truncate-table"
        : second === "TABLE"
          ? "drop-table"
          : "drop-index";
    risk = "potentially-destructive";
  } else if (["INSERT", "UPDATE", "DELETE"].includes(head ?? "")) {
    kind = head!.toLowerCase();
    risk = head === "INSERT" ? "data-change" : "potentially-destructive";
    dml = dmlProjection(tokens, kind as "insert" | "update" | "delete");
    if (dml) semantic = "typed-dml-projection";
  } else if (head === "SELECT") {
    dml = dmlProjection(tokens, "select");
    if (dml) {
      kind = "select";
      risk = "read-only-review";
      semantic = "typed-dml-projection";
    }
  } else if (
    (head === "BEGIN" && ["TRAN", "TRANSACTION"].includes(second ?? "")) ||
    head === "COMMIT" ||
    head === "ROLLBACK" ||
    head === "SAVE"
  ) {
    kind = "transaction-control";
  }
  let transaction = "none";
  let savepointSha256: string | null = null;
  const sequence = words.join(" ");
  if (kind === "transaction-control") {
    const name = tokens[2];
    if (
      tokens.length === 3 &&
      (head === "SAVE" || head === "ROLLBACK") &&
      ["TRAN", "TRANSACTION"].includes(second ?? "") &&
      name?.kind === "word" &&
      identifier(tokens, 2) &&
      name.identity &&
      /^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(name.identity)
    ) {
      transaction = head === "SAVE" ? "savepoint" : "rollback-savepoint";
      savepointSha256 = createHash("sha256")
        .update(name.identity, "utf8")
        .digest("hex");
    } else
      transaction = /^(BEGIN TRAN|BEGIN TRANSACTION)$/.test(sequence)
        ? "begin"
        : /^(COMMIT|COMMIT TRAN|COMMIT TRANSACTION)$/.test(sequence)
          ? "commit"
          : /^(ROLLBACK|ROLLBACK TRAN|ROLLBACK TRANSACTION)$/.test(sequence)
            ? "rollback"
            : "unknown";
  } else if (
    words.some((word) =>
      [
        "BEGIN",
        "COMMIT",
        "ROLLBACK",
        "SAVE",
        "TRANSACTION",
        "IMPLICIT_TRANSACTIONS",
        "XACT_ABORT",
      ].includes(word),
    )
  ) {
    transaction = "unknown";
  }
  return {
    kind,
    risk,
    ...base,
    semantic,
    columns,
    references,
    transaction,
    savepointSha256,
    tableConstraints,
    index,
    dml,
  };
}

export type SqlServerReference = {
  batch: number;
  statement: number;
  operation:
    | "create"
    | "alter"
    | "drop"
    | "write"
    | "read"
    | "foreign-key"
    | "index";
  identity: readonly [string, string] | null;
};

/** Explicit two-part table names only. Do not infer default schema, case
 * folding, aliases, quoted-identifier session settings or cross-database scope. */
function collectReferences(
  tokens: readonly Token[],
  kind: string,
  batch: number,
  statement: number,
  emit: (reference: SqlServerReference) => void,
) {
  const words = tokens.map((t) => (t.kind === "word" ? t.text : ""));
  const name = (index: number): readonly [string, string] | null => {
    if (
      !identifier(tokens, index) ||
      tokens[index + 1]?.text !== "." ||
      !identifier(tokens, index + 2) ||
      tokens[index + 3]?.text === "."
    )
      return null;
    const a = tokens[index]?.identity,
      b = tokens[index + 2]?.identity;
    if (!a || !b || a.length > 128 || b.length > 128) return null;
    return [a, b];
  };
  const add = (operation: SqlServerReference["operation"], index: number) =>
    emit({ batch, statement, operation, identity: name(index) });
  switch (kind) {
    case "create-table":
      add("create", 2);
      break;
    case "alter-table":
      add("alter", 2);
      break;
    case "drop-table": {
      const targets = dropTableTargets(tokens);
      if (!targets) add("drop", tokens.length);
      else for (const target of targets) add("drop", target);
      break;
    }
    case "truncate-table":
      add("write", 2);
      break;
    case "insert":
      add("write", words[1] === "INTO" ? 2 : 1);
      break;
    case "update":
      add("write", 1);
      break;
    case "delete":
      add("write", words[1] === "FROM" ? 2 : 1);
      break;
    case "select":
      add("read", words.indexOf("FROM") + 1);
      break;
    case "create-index":
    case "drop-index": {
      const index = words.indexOf("ON");
      add("index", index < 0 ? tokens.length : index + 1);
      break;
    }
  }
  if (kind === "create-table" || kind === "alter-table")
    for (const [i, word] of words.entries())
      if (word === "REFERENCES") add("foreign-key", i + 1);
}

/** Lexical risk hints only, not a grammar proof or an executable plan. */
export function inspectSqlServerStatic(
  sql: string,
  onReference?: (reference: SqlServerReference) => void,
) {
  const batches = splitSqlServerBatches(sql);
  const starts = [0];
  for (let i = 0; i < sql.length; i++)
    if (sql[i] === "\n" || (sql[i] === "\r" && sql[i + 1] !== "\n"))
      starts.push(i + 1);
  const position = (offset: number) => {
    let lo = 0,
      hi = starts.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (starts[mid]! <= offset) lo = mid;
      else hi = mid;
    }
    return { line: lo + 1, column: offset - starts[lo]! + 1 };
  };
  let totalStatements = 0;
  return batches.map((batch, batchIndex) => {
    const tokens = tokenize(sql.slice(batch.start, batch.end));
    const statements: (ReturnType<typeof classify> & {
      span: { start: number; end: number };
      line: number;
      column: number;
    })[] = [];
    const append = (part: Token[]) => {
      const result = classify(part);
      if (++totalStatements > 10000) throw Error("TSQL_STATEMENT_LIMIT");
      const start = batch.start + part[0]!.start,
        end = batch.start + part.at(-1)!.end;
      statements.push({ ...result, span: { start, end }, ...position(start) });
      if (onReference)
        collectReferences(
          part,
          result.kind,
          batchIndex + 1,
          statements.length,
          onReference,
        );
    };
    let start = 0,
      depth = 0;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      if (t.kind !== "symbol") continue;
      if (t.text === "(") {
        if (++depth > 64) throw Error("TSQL_GROUP_LIMIT");
      } else if (t.text === ")") {
        if (--depth < 0) throw Error("TSQL_UNBALANCED_GROUP");
      } else if (t.text === ";" && depth === 0) {
        if (i > start) append(tokens.slice(start, i));
        start = i + 1;
      }
      if (statements.length > 10000) throw Error("TSQL_STATEMENT_LIMIT");
    }
    if (depth !== 0) throw Error("TSQL_UNBALANCED_GROUP");
    if (start < tokens.length) append(tokens.slice(start));
    return { ...batch, statements };
  });
}
