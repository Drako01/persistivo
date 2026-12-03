import { limits } from "./migrations.js";
import type { EngineFamily } from "./engine-registry.js";
import type { Span } from "./lexical.js";

type RelationalFamily = Exclude<EngineFamily, "postgresql">;
type Token = {
  kind: "word" | "quoted" | "literal" | "symbol";
  value: string;
  start: number;
  end: number;
};
export type DialectFeature =
  | "primary-key"
  | "foreign-key"
  | "unique"
  | "check"
  | "default"
  | "not-null"
  | "type-change"
  | "backfill"
  | "filter"
  | "online-ddl"
  | "storage-engine"
  | "collation"
  | "charset"
  | "returning"
  | "sequence"
  | "system-versioning"
  | "strict-table"
  | "without-rowid"
  | "transaction-control"
  | "referential-action"
  | "deferred-constraint"
  | "nullability-change"
  | "default-change"
  | "composite-key"
  | "constraint-not-valid"
  | "nulls-not-distinct"
  | "dependency-scope-unknown";
export type DialectReference = {
  role: "defines" | "reads" | "mutates" | "drops";
  span: Span;
  objectKind?: "index" | "sequence";
};
export type DialectStatement = {
  kind: string;
  span: Span;
  line: number;
  column: number;
  durability: "transactional" | "implicit-commit" | "standalone" | "unknown";
  risk: "destructive" | "data-change" | "schema-change" | "unknown";
  features?: DialectFeature[];
  references?: DialectReference[];
  executable: false;
};
export type DialectInspection = {
  family: EngineFamily;
  status: "partial" | "unsupported" | "malformed";
  reason: string;
  statements: DialectStatement[];
  executable: false;
};
type Policy = {
  family: RelationalFamily;
  mysqlComments: boolean;
  bracketIdentifiers: boolean;
  ambiguousBackslash: boolean;
};
const mysqlPolicy: Policy = {
  family: "mysql",
  mysqlComments: true,
  bracketIdentifiers: false,
  ambiguousBackslash: true,
};
const mariaPolicy: Policy = {
  family: "mariadb",
  mysqlComments: true,
  bracketIdentifiers: false,
  ambiguousBackslash: true,
};
const sqlitePolicy: Policy = {
  family: "sqlite",
  mysqlComments: false,
  bracketIdentifiers: true,
  ambiguousBackslash: false,
};
const backtick = String.fromCharCode(96);
class LexicalError extends Error {
  constructor(
    readonly status: "unsupported" | "malformed",
    reason: string,
  ) {
    super(reason);
  }
}
const fail = (reason: string): never => {
  throw new LexicalError("unsupported", reason);
};
const malformed = (reason: string): never => {
  throw new LexicalError("malformed", reason);
};
const alpha = (c: string) => /[A-Za-z_]/.test(c);
const word = (c: string) => /[A-Za-z0-9_$]/.test(c);
const unsafe = new Set([
  "ATTACH",
  "DETACH",
  "PRAGMA",
  "DELIMITER",
  "LOAD",
  "OUTFILE",
  "DUMPFILE",
  "INSTALL",
  "UNINSTALL",
  "GRANT",
  "REVOKE",
  "CALL",
  "EXECUTE",
  "PREPARE",
  "HANDLER",
  "LOAD_EXTENSION",
  "VACUUM",
  "CREATE_FUNCTION",
  "SQL_MODE",
  "SOURCE",
  "SYSTEM",
  "TRIGGER",
  "PROCEDURE",
  "FUNCTION",
  "EVENT",
  "DEFINER",
  "TEMP",
  "TEMPORARY",
  "VIRTUAL",
  "SELECT",
  "WITH",
]);
function scan(sql: string, p: Policy): Token[][] {
  if (sql.length > limits.bytes) fail("INPUT_LIMIT");
  if (sql.includes("\0")) malformed("NUL");
  const batches: Token[][] = [];
  let current: Token[] = [];
  let i = 0,
    total = 0,
    depth = 0;
  const emit = (kind: Token["kind"], value: string, start: number) => {
    if (++total > 100000 || current.length >= 20000) fail("TOKEN_LIMIT");
    current.push({ kind, value, start, end: i });
  };
  const finish = () => {
    if (depth !== 0) malformed("UNBALANCED_PARENTHESIS");
    if (current.length) batches.push(current);
    if (batches.length > 10000) fail("STATEMENT_LIMIT");
    current = [];
  };
  while (i < sql.length) {
    const c = sql[i]!;
    if (/[ \t\r\n\f]/.test(c)) {
      i++;
      continue;
    }
    if (
      sql.startsWith("--", i) &&
      (!p.mysqlComments ||
        i + 2 === sql.length ||
        /[\x00-\x20]/.test(sql[i + 2]!))
    ) {
      while (i < sql.length && !/[\r\n]/.test(sql[i]!)) i++;
      continue;
    }
    if (p.mysqlComments && c === "#") {
      while (i < sql.length && !/[\r\n]/.test(sql[i]!)) i++;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      if (
        sql.startsWith("/*!", i) ||
        sql.startsWith("/*M!", i) ||
        sql.startsWith("/*m!", i) ||
        sql.startsWith("/*+", i)
      )
        fail("EXECUTABLE_OR_HINT_COMMENT");
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) malformed("OPEN_COMMENT");
      if (sql.slice(i + 2, end).includes("/*")) fail("NESTED_COMMENT");
      i = end + 2;
      continue;
    }
    const start = i;
    if (
      c === "'" ||
      c === '"' ||
      c === backtick ||
      (p.bracketIdentifiers && c === "[")
    ) {
      const close = c === "[" ? "]" : c;
      i++;
      let closed = false;
      while (i < sql.length) {
        const ch = sql[i++]!;
        if (ch === "\\" && p.ambiguousBackslash && (c === "'" || c === '"'))
          fail("AMBIGUOUS_SQL_MODE_ESCAPE");
        if (ch === close) {
          if (c !== "[" && sql[i] === close) i++;
          else {
            closed = true;
            break;
          }
        }
      }
      if (!closed) malformed("OPEN_QUOTE");
      emit(
        c === "'" || (c === '"' && p.mysqlComments) ? "literal" : "quoted",
        "",
        start,
      );
      continue;
    }
    if (c === ";") {
      i++;
      if (depth !== 0) malformed("SEMICOLON_IN_GROUP");
      if (current.length) emit("symbol", ";", start);
      finish();
      continue;
    }
    if (alpha(c)) {
      i++;
      while (i < sql.length && word(sql[i]!)) i++;
      emit("word", sql.slice(start, i).toUpperCase(), start);
      continue;
    }
    if (/[0-9]/.test(c)) {
      i++;
      while (i < sql.length && /[0-9]/.test(sql[i]!)) i++;
      emit("literal", "", start);
      continue;
    }
    if ("(),.=+-*/<>!%&|~".includes(c)) {
      i++;
      if (c === "(" && ++depth > 64) fail("NESTING_LIMIT");
      if (c === ")" && --depth < 0) malformed("UNBALANCED_PARENTHESIS");
      emit("symbol", c, start);
      continue;
    }
    fail("UNSUPPORTED_TOKEN");
  }
  finish();
  return batches;
}
// Only an outer WHERE constrains the affected target rows.
function topLevelTokens(tokens: Token[]): Token[] {
  const result: Token[] = [];
  let depth = 0;
  for (const token of tokens) {
    if (token.kind === "symbol" && token.value === "(") depth++;
    else if (token.kind === "symbol" && token.value === ")") depth--;
    else if (depth === 0) result.push(token);
  }
  return result;
}
function classify(
  tokens: Token[],
  family: RelationalFamily,
): Pick<DialectStatement, "kind" | "durability" | "risk"> {
  const unknown = {
    kind: "unsupported",
    durability: "unknown",
    risk: "unknown",
  } as const;
  const w = tokens.filter((t) => t.kind === "word").map((t) => t.value);
  if (w.some((t) => unsafe.has(t))) return unknown;
  const body = tokens.at(-1)?.value === ";" ? tokens.slice(0, -1) : tokens;
  const isIdentifier = (i: number) =>
    ["word", "quoted"].includes(body[i]?.kind ?? "");
  const targetEnd = (i: number) => {
    if (!isIdentifier(i)) return -1;
    if (body[i + 1]?.value !== ".") return i + 1;
    return isIdentifier(i + 2) ? i + 3 : -1;
  };
  if (
    (family === "mysql" && w.includes("RETURNING")) ||
    (family !== "mariadb" && w.includes("SYSTEM") && w.includes("VERSIONING"))
  )
    return unknown;
  const at = (index: number, value: string) =>
    tokens[index]?.kind === "word" && tokens[index]?.value === value;
  const ddl = (kind: string, destructive = false) => ({
    kind,
    durability:
      family === "sqlite"
        ? ("transactional" as const)
        : ("implicit-commit" as const),
    risk: destructive ? ("destructive" as const) : ("schema-change" as const),
  });
  const dml = (kind: string, destructive: boolean) => ({
    kind,
    durability:
      family === "sqlite" ? ("transactional" as const) : ("unknown" as const),
    risk: destructive ? ("destructive" as const) : ("data-change" as const),
  });
  if (at(0, "CREATE")) {
    if (at(1, "SEQUENCE"))
      return family === "mariadb" ? ddl("create-sequence") : unknown;
    if (at(1, "TABLE")) {
      const start = at(2, "IF") && at(3, "NOT") && at(4, "EXISTS") ? 5 : 2;
      const end = targetEnd(start);
      if (
        end < 0 ||
        body[end]?.value !== "(" ||
        !isIdentifier(end + 1) ||
        body[end + 2]?.value === ")"
      )
        return unknown;
      return ddl("create-table");
    }
    if (at(1, "INDEX") || (at(1, "UNIQUE") && at(2, "INDEX")))
      return ddl("create-index");
  }
  if (at(0, "DROP")) {
    if (at(1, "SEQUENCE"))
      return family === "mariadb" ? ddl("drop-sequence", true) : unknown;
    if (at(1, "TABLE")) {
      const start = at(2, "IF") && at(3, "EXISTS") ? 4 : 2;
      const end = targetEnd(start);
      if (
        end < 0 ||
        (end !== body.length &&
          !(
            end + 1 === body.length &&
            ["RESTRICT", "CASCADE"].includes(body[end]?.value ?? "")
          ))
      )
        return unknown;
      return ddl("drop-table", true);
    }
    if (at(1, "INDEX")) return ddl("drop-index");
  }
  if (at(0, "TRUNCATE") && family !== "sqlite") {
    const end = targetEnd(at(1, "TABLE") ? 2 : 1);
    return end === body.length ? ddl("truncate", true) : unknown;
  }
  if (at(0, "REINDEX") && family === "sqlite") return ddl("rebuild-index");
  if (at(0, "ALTER") && at(1, "TABLE")) {
    const outer = topLevelTokens(tokens);
    // Never classify only the first action of a compound ALTER. Engine
    // options may follow a single action, but other actions remain unknown.
    if (
      outer.some(
        (t, i) =>
          t.kind === "symbol" &&
          t.value === "," &&
          !["ALGORITHM", "LOCK"].includes(outer[i + 1]?.value ?? ""),
      )
    )
      return unknown;
    // Qualified identifiers are skipped by recognizing the operation only at the exact target boundary.
    const identifier = (i: number) =>
      ["word", "quoted"].includes(tokens[i]?.kind ?? "");
    let pos = 3;
    if (!identifier(2)) return unknown;
    if (tokens[pos]?.value === ".") {
      if (!identifier(pos + 1)) return unknown;
      pos += 2;
    }
    if (pos + 1 >= body.length) {
      if (family !== "sqlite" && at(pos, "FORCE")) return ddl("rebuild-table");
      return unknown;
    }
    if (at(pos, "ADD")) {
      if (
        [
          "CONSTRAINT",
          "FOREIGN",
          "PRIMARY",
          "UNIQUE",
          "CHECK",
          "INDEX",
          "KEY",
        ].includes(tokens[pos + 1]?.value ?? "")
      ) {
        return family === "sqlite" ? unknown : ddl("add-constraint-or-index");
      }
      const column = at(pos + 1, "COLUMN") ? pos + 2 : pos + 1;
      return isIdentifier(column) && body[column + 1]?.kind === "word"
        ? ddl("add-column")
        : unknown;
    }
    if (at(pos, "DROP")) {
      if (
        ["CONSTRAINT", "FOREIGN", "PRIMARY", "INDEX", "KEY", "CHECK"].includes(
          tokens[pos + 1]?.value ?? "",
        )
      )
        return family === "sqlite" ? unknown : ddl("drop-constraint-or-index");
      const column = at(pos + 1, "COLUMN") ? pos + 2 : pos + 1;
      return isIdentifier(column) && column + 1 === body.length
        ? ddl("drop-column", true)
        : unknown;
    }
    if (at(pos, "RENAME")) {
      if (at(pos + 1, "TO"))
        return pos === 3 && isIdentifier(pos + 2) && pos + 3 === body.length
          ? ddl("rename")
          : unknown;
      if (
        at(pos + 1, "COLUMN") ||
        (family !== "sqlite" && at(pos + 1, "INDEX"))
      )
        return isIdentifier(pos + 2) &&
          at(pos + 3, "TO") &&
          isIdentifier(pos + 4) &&
          pos + 5 === body.length
          ? ddl("rename")
          : unknown;
      return unknown;
    }
    if (family !== "sqlite" && at(pos, "FORCE")) return ddl("rebuild-table");
    if (family !== "sqlite" && (at(pos, "MODIFY") || at(pos, "CHANGE"))) {
      const column = at(pos + 1, "COLUMN") ? pos + 2 : pos + 1;
      const type = column + (at(pos, "CHANGE") ? 2 : 1);
      return isIdentifier(column) &&
        (!at(pos, "CHANGE") || isIdentifier(column + 1)) &&
        body[type]?.kind === "word"
        ? ddl("change-column-definition", true)
        : unknown;
    }
    if (family !== "sqlite" && at(pos, "ALTER")) {
      const column = at(pos + 1, "COLUMN") ? pos + 2 : pos + 1;
      if (
        isIdentifier(column) &&
        ((at(column + 1, "SET") &&
          at(column + 2, "DEFAULT") &&
          column + 3 < body.length) ||
          (at(column + 1, "DROP") &&
            at(column + 2, "DEFAULT") &&
            column + 3 === body.length))
      )
        return ddl("alter-column");
      return unknown;
    }
    if (
      family !== "sqlite" &&
      (at(pos, "CONVERT") ||
        at(pos, "DEFAULT") ||
        at(pos, "CHARACTER") ||
        at(pos, "CHARSET") ||
        at(pos, "COLLATE") ||
        at(pos, "ENGINE"))
    ) {
      const option = body.slice(pos).map((t) => t.value);
      if (
        /^(?:CONVERT TO |DEFAULT )?(?:CHARACTER SET|CHARSET|COLLATE|ENGINE)(?: =)? [A-Z0-9_$]+(?: COLLATE(?: =)? [A-Z0-9_$]+)?$/.test(
          option.join(" "),
        )
      )
        return ddl("alter-table-options");
    }
  }
  if (
    at(0, "BEGIN") ||
    (at(0, "START") && at(1, "TRANSACTION")) ||
    at(0, "COMMIT") ||
    at(0, "ROLLBACK") ||
    at(0, "SAVEPOINT") ||
    (at(0, "RELEASE") && at(1, "SAVEPOINT"))
  )
    return {
      kind: "transaction-control",
      durability: "transactional",
      risk: "unknown",
    };
  if (at(0, "INSERT") && at(1, "INTO")) {
    const end = targetEnd(2);
    const outer = topLevelTokens(body);
    const valueIndex = body.findIndex(
      (t, i) => i >= end && t.kind === "word" && t.value === "VALUES",
    );
    if (
      end < 0 ||
      valueIndex < end ||
      body[valueIndex + 1]?.value !== "(" ||
      body[valueIndex + 2]?.value === ")" ||
      outer.some(
        (t) =>
          t.kind === "word" &&
          [
            "ON",
            "CONFLICT",
            "DUPLICATE",
            "RETURNING",
            "REPLACE",
            "UPDATE",
          ].includes(t.value),
      )
    )
      return unknown;
    if (body.at(-1)?.value !== ")") return unknown;
    return dml("insert", false);
  }
  const outerWords = topLevelTokens(tokens)
    .filter((t) => t.kind === "word")
    .map((t) => t.value);
  const filtered = outerWords.includes("WHERE");
  const outer = topLevelTokens(tokens);
  const targetHasComma = (boundary: number) =>
    outer
      .slice(1, boundary)
      .some((t) => t.kind === "symbol" && t.value === ",");
  const boundary = (keyword: string) =>
    outer.findIndex((t) => t.kind === "word" && t.value === keyword);
  if (at(0, "UPDATE") && outerWords.includes("SET")) {
    if (
      ["JOIN", "FROM", "USING"].some((word) => outerWords.includes(word)) ||
      targetHasComma(boundary("SET")) ||
      targetEnd(1) < 0 ||
      !outer
        .slice(boundary("SET") + 1, filtered ? boundary("WHERE") : outer.length)
        .some((t) => t.value === "=") ||
      (filtered && boundary("WHERE") >= outer.length - 2)
    )
      return unknown;
    return dml(filtered ? "update-filtered" : "update-unfiltered", !filtered);
  }
  if (at(0, "DELETE") && at(1, "FROM")) {
    const where = boundary("WHERE");
    if (
      ["JOIN", "USING"].some((word) => outerWords.includes(word)) ||
      targetHasComma(where < 0 ? outer.length : where) ||
      targetEnd(2) < 0 ||
      (filtered && where >= outer.length - 2)
    )
      return unknown;
    return dml(filtered ? "delete-filtered" : "delete-unfiltered", !filtered);
  }
  return unknown;
}
function features(
  tokens: Token[],
  kind: string,
  family: RelationalFamily,
): DialectFeature[] {
  const result = new Set<DialectFeature>(),
    has = (v: string) => tokens.some((t) => t.kind === "word" && t.value === v),
    pair = (a: string, b: string) =>
      tokens.some(
        (t, i) =>
          t.kind === "word" &&
          t.value === a &&
          tokens[i + 1]?.kind === "word" &&
          tokens[i + 1]?.value === b,
      );
  if (kind === "unsupported") return [];
  const schema =
    kind === "create-table" ||
    kind === "create-index" ||
    kind === "add-column" ||
    kind === "alter-column" ||
    kind === "change-column-definition" ||
    kind === "add-constraint-or-index" ||
    kind === "rebuild-table" ||
    kind === "alter-table-options";
  if (schema && pair("PRIMARY", "KEY")) result.add("primary-key");
  if (schema && (pair("FOREIGN", "KEY") || has("REFERENCES")))
    result.add("foreign-key");
  if (schema && has("UNIQUE")) result.add("unique");
  if (schema && has("CHECK")) result.add("check");
  if (schema && (pair("ON", "DELETE") || pair("ON", "UPDATE")))
    result.add("referential-action");
  if (schema && family === "sqlite" && has("DEFERRABLE"))
    result.add("deferred-constraint");
  if (schema && has("DEFAULT")) result.add("default");
  if (kind === "alter-column") result.add("default-change");
  if (schema && pair("NOT", "NULL")) result.add("not-null");
  if (kind === "change-column-definition") result.add("nullability-change");
  if (kind === "change-column-definition") result.add("type-change");
  if (kind === "update-filtered" || kind === "delete-filtered") {
    result.add("filter");
    const outer = topLevelTokens(tokens),
      where = outer.find((t) => t.kind === "word" && t.value === "WHERE"),
      predicate = where
        ? tokens.slice(tokens.indexOf(where) + 1).filter((t) => t.value !== ";")
        : [];
    if (
      kind === "update-filtered" &&
      where !== undefined &&
      predicate.length === 3 &&
      ["word", "quoted"].includes(predicate[0]!.kind) &&
      predicate[1]!.kind === "word" &&
      predicate[1]!.value === "IS" &&
      predicate[2]!.kind === "word" &&
      predicate[2]!.value === "NULL"
    ) {
      // Require an unambiguous same-column assignment. Quoted identities
      // are intentionally not normalized without catalog case semantics.
      const set = outer.findIndex(
        (t) => t.kind === "word" && t.value === "SET",
      );
      const assignment = outer.slice(set + 1, outer.indexOf(where));
      if (
        set >= 0 &&
        assignment.length >= 3 &&
        !assignment.some((t) => t.kind === "symbol" && t.value === ",") &&
        assignment[0]?.kind === "word" &&
        predicate[0]?.kind === "word" &&
        assignment[0].value === predicate[0].value &&
        assignment[1]?.value === "="
      )
        result.add("backfill");
    }
  }
  if (schema && family !== "sqlite" && (has("ALGORITHM") || has("LOCK")))
    result.add("online-ddl");
  if (schema && family !== "sqlite" && has("ENGINE"))
    result.add("storage-engine");
  if (schema && has("COLLATE")) result.add("collation");
  if (
    schema &&
    family !== "sqlite" &&
    (pair("CHARACTER", "SET") || has("CHARSET"))
  )
    result.add("charset");
  if (family !== "mysql" && has("RETURNING")) result.add("returning");
  if (family === "mariadb" && has("SEQUENCE")) result.add("sequence");
  if (family === "mariadb" && pair("SYSTEM", "VERSIONING"))
    result.add("system-versioning");
  if (kind === "create-table" && family === "sqlite" && has("STRICT"))
    result.add("strict-table");
  if (
    kind === "create-table" &&
    family === "sqlite" &&
    pair("WITHOUT", "ROWID")
  )
    result.add("without-rowid");
  if (kind === "transaction-control") result.add("transaction-control");
  if (
    (family === "sqlite" && kind === "rebuild-index") ||
    (family !== "sqlite" && kind === "drop-index" && !has("ON"))
  )
    result.add("dependency-scope-unknown");
  return [...result];
}
function references(
  tokens: Token[],
  kind: string,
  family: RelationalFamily,
): DialectReference[] {
  if (kind === "unsupported") return [];
  const result: DialectReference[] = [];
  const at = (i: number, v: string) =>
    tokens[i]?.kind === "word" && tokens[i]?.value === v;
  const identifier = (i: number) =>
    ["word", "quoted"].includes(tokens[i]?.kind ?? "");
  const read = (
    i: number,
    role: DialectReference["role"],
    objectKind?: DialectReference["objectKind"],
  ) => {
    if (at(i, "IF") && at(i + 1, "NOT") && at(i + 2, "EXISTS")) i += 3;
    else if (at(i, "IF") && at(i + 1, "EXISTS")) i += 2;
    if (!identifier(i)) return;
    let end = i;
    if (tokens[i + 1]?.value === "." && identifier(i + 2)) end = i + 2;
    result.push({
      role,
      ...(objectKind ? { objectKind } : {}),
      span: { start: tokens[i]!.start, end: tokens[end]!.end },
    });
  };
  if (kind === "create-table") read(2, "defines");
  else if (kind === "drop-table") read(2, "drops");
  else if (kind === "create-sequence") read(2, "defines", "sequence");
  else if (kind === "drop-sequence") read(2, "drops", "sequence");
  else if (kind === "truncate") read(at(1, "TABLE") ? 2 : 1, "mutates");
  else if (kind === "insert") read(2, "mutates");
  else if (kind.startsWith("update")) read(1, "mutates");
  else if (kind.startsWith("delete")) read(2, "mutates");
  else if (at(0, "ALTER") && at(1, "TABLE")) {
    const boundary = tokens[3]?.value === "." ? 5 : 3;
    if (kind === "rename" && at(boundary, "RENAME") && at(boundary + 1, "TO")) {
      read(2, "drops");
      read(boundary + 2, "defines");
    } else read(2, "mutates");
  } else if (kind === "create-index" || kind === "drop-index") {
    const on = tokens.findIndex(
      (t, i) => i > 1 && t.kind === "word" && t.value === "ON",
    );
    if (on >= 0) read(on + 1, "mutates");
    if (family === "sqlite")
      read(
        kind === "create-index" && at(1, "UNIQUE") ? 3 : 2,
        kind === "create-index" ? "defines" : "drops",
        "index",
      );
  }
  if (kind === "create-table" || at(0, "ALTER"))
    for (const [i, t] of tokens.entries())
      if (t.kind === "word" && t.value === "REFERENCES") read(i + 1, "reads");
  return result;
}
function inspect(sql: string, policy: Policy): DialectInspection {
  try {
    const batches = scan(sql, policy);
    const statements: DialectStatement[] = [];
    let offset = 0,
      line = 1,
      column = 1;
    for (const tokens of batches) {
      const start = tokens[0]!.start;
      while (offset < start) {
        const ch = sql[offset++]!;
        if (ch === "\r") {
          line++;
          column = 1;
        } else if (ch === "\n") {
          if (sql[offset - 2] !== "\r") line++;
          column = 1;
        } else column++;
      }
      const classification = classify(tokens, policy.family);
      statements.push({
        ...classification,
        features: features(tokens, classification.kind, policy.family),
        references: references(tokens, classification.kind, policy.family),
        span: { start, end: tokens.at(-1)!.end },
        line,
        column,
        executable: false,
      });
    }
    const unsupported = statements.some((s) => s.kind === "unsupported");
    return {
      family: policy.family,
      status: unsupported ? "unsupported" : "partial",
      reason: unsupported ? "UNKNOWN_CONSTRUCT" : "STATIC_CLASSIFICATION_ONLY",
      statements,
      executable: false,
    };
  } catch (e) {
    return {
      family: policy.family,
      status: e instanceof LexicalError ? e.status : "unsupported",
      reason: e instanceof LexicalError ? e.message : "ANALYSIS_BLOCKED",
      statements: [],
      executable: false,
    };
  }
}
// Separate adapter entry points. Shared scanner deliberately refuses mode-dependent constructs.
export const inspectMysql = (sql: string) => inspect(sql, mysqlPolicy);
export const inspectMariaDb = (sql: string) => inspect(sql, mariaPolicy);
export const inspectSqlite = (sql: string) => inspect(sql, sqlitePolicy);
