import { limits } from "./migrations.js";
import type { EngineFamily } from "./engine-registry.js";
import type { Span } from "./lexical.js";

type RelationalFamily = Exclude<EngineFamily, "postgresql">;
type Token = { kind: "word" | "quoted" | "literal" | "symbol"; value: string; start: number; end: number };
export type DialectStatement = {
  kind: string;
  span: Span;
  line: number;
  column: number;
  durability: "transactional" | "implicit-commit" | "standalone" | "unknown";
  risk: "destructive" | "data-change" | "schema-change" | "unknown";
  executable: false;
};
export type DialectInspection = {
  family: EngineFamily;
  status: "partial" | "unsupported" | "malformed";
  reason: string;
  statements: DialectStatement[];
  executable: false;
};
type Policy = { family: RelationalFamily; mysqlComments: boolean; bracketIdentifiers: boolean; ambiguousBackslash: boolean };
const mysqlPolicy: Policy = { family: "mysql", mysqlComments: true, bracketIdentifiers: false, ambiguousBackslash: true };
const mariaPolicy: Policy = { family: "mariadb", mysqlComments: true, bracketIdentifiers: false, ambiguousBackslash: true };
const sqlitePolicy: Policy = { family: "sqlite", mysqlComments: false, bracketIdentifiers: true, ambiguousBackslash: false };
const backtick = String.fromCharCode(96);
class LexicalError extends Error {
  constructor(readonly status: "unsupported" | "malformed", reason: string) { super(reason); }
}
const fail = (reason: string): never => { throw new LexicalError("unsupported", reason); };
const malformed = (reason: string): never => { throw new LexicalError("malformed", reason); };
const alpha = (c: string) => /[A-Za-z_]/.test(c);
const word = (c: string) => /[A-Za-z0-9_$]/.test(c);
const unsafe = new Set(["ATTACH","DETACH","PRAGMA","DELIMITER","LOAD","OUTFILE","DUMPFILE","INSTALL","UNINSTALL","GRANT","REVOKE","CALL","EXECUTE","PREPARE","HANDLER","LOAD_EXTENSION","VACUUM","CREATE_FUNCTION","SQL_MODE","SOURCE","SYSTEM","TRIGGER","PROCEDURE","FUNCTION","EVENT","DEFINER","TEMP","TEMPORARY","VIRTUAL","SELECT","WITH"]);
function scan(sql: string, p: Policy): Token[][] {
  if (sql.length > limits.bytes) fail("INPUT_LIMIT");
  if (sql.includes("\0")) malformed("NUL");
  const batches: Token[][] = [];
  let current: Token[] = [];
  let i = 0, total = 0, depth = 0;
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
    if (/[ \t\r\n\f]/.test(c)) { i++; continue; }
    if (sql.startsWith("--", i) && (!p.mysqlComments || i + 2 === sql.length || /[\x00-\x20]/.test(sql[i+2]!))) {
      while (i < sql.length && !/[\r\n]/.test(sql[i]!)) i++;
      continue;
    }
    if (p.mysqlComments && c === "#") {
      while (i < sql.length && !/[\r\n]/.test(sql[i]!)) i++;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      if (sql.startsWith("/*!", i) || sql.startsWith("/*M!", i) || sql.startsWith("/*m!", i) || sql.startsWith("/*+", i)) fail("EXECUTABLE_OR_HINT_COMMENT");
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) malformed("OPEN_COMMENT");
      if (sql.slice(i + 2, end).includes("/*")) fail("NESTED_COMMENT");
      i = end + 2;
      continue;
    }
    const start = i;
    if (c === "'" || c === '"' || c === backtick || (p.bracketIdentifiers && c === "[")) {
      const close = c === "[" ? "]" : c;
      i++;
      let closed = false;
      while (i < sql.length) {
        const ch = sql[i++]!;
        if (ch === "\\" && p.ambiguousBackslash && (c === "'" || c === '"')) fail("AMBIGUOUS_SQL_MODE_ESCAPE");
        if (ch === close) {
          if (c !== "[" && sql[i] === close) i++;
          else { closed = true; break; }
        }
      }
      if (!closed) malformed("OPEN_QUOTE");
      emit(c === "'" || (c === '"' && p.mysqlComments) ? "literal" : "quoted", "", start);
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
function classify(tokens: Token[], family: RelationalFamily): Pick<DialectStatement, "kind" | "durability" | "risk"> {
  const unknown = { kind: "unsupported", durability: "unknown", risk: "unknown" } as const;
  const w = tokens.filter(t => t.kind === "word").map(t => t.value);
  if (w.some(t => unsafe.has(t))) return unknown;
  const at = (index: number, value: string) => tokens[index]?.kind === "word" && tokens[index]?.value === value;
  const ddl = (kind: string, destructive = false) => ({
    kind, durability: family === "sqlite" ? "transactional" as const : "implicit-commit" as const,
    risk: destructive ? "destructive" as const : "schema-change" as const,
  });
  const dml = (kind: string, destructive: boolean) => ({
    kind, durability: family === "sqlite" ? "transactional" as const : "unknown" as const,
    risk: destructive ? "destructive" as const : "data-change" as const,
  });
  if (at(0,"CREATE")) {
    if (at(1,"TABLE") && tokens.some(t=>t.value==="(")) return ddl("create-table");
    if (at(1,"INDEX") || (at(1,"UNIQUE") && at(2,"INDEX"))) return ddl("create-index");
  }
  if (at(0,"DROP")) {
    if (at(1,"TABLE")) return ddl("drop-table", true);
    if (at(1,"INDEX")) return ddl("drop-index");
  }
  if (at(0,"TRUNCATE") && family !== "sqlite") return ddl("truncate", true);
  if (at(0,"ALTER") && at(1,"TABLE")) {
    // Qualified identifiers are skipped by recognizing the operation only at the exact target boundary.
    const identifier = (i: number) => ["word","quoted"].includes(tokens[i]?.kind ?? "");
    let pos = 3;
    if (!identifier(2)) return unknown;
    if (tokens[pos]?.value === ".") { if (!identifier(pos+1)) return unknown; pos += 2; }
    if (at(pos,"ADD")) {
      if (["CONSTRAINT","FOREIGN","PRIMARY","UNIQUE","CHECK","INDEX","KEY"].includes(tokens[pos+1]?.value ?? "")) {
        return family === "sqlite" ? unknown : ddl("add-constraint-or-index");
      }
      return ddl("add-column");
    }
    if (at(pos,"DROP")) {
      if (["CONSTRAINT","FOREIGN","PRIMARY","INDEX","KEY","CHECK"].includes(tokens[pos+1]?.value ?? "")) return family === "sqlite" ? unknown : ddl("drop-constraint-or-index");
      return ddl("drop-column", true);
    }
    if (at(pos,"RENAME")) return ddl("rename");
    if (family !== "sqlite" && (at(pos,"MODIFY") || at(pos,"CHANGE"))) return ddl("change-column-definition", true);
    if (family !== "sqlite" && at(pos,"ALTER")) return ddl("alter-column");
  }
  if (at(0,"INSERT") && at(1,"INTO") && w.includes("VALUES")) return dml("insert", false);
  if (at(0,"UPDATE") && w.includes("SET")) return dml(w.includes("WHERE") ? "update-filtered" : "update-unfiltered", !w.includes("WHERE"));
  if (at(0,"DELETE") && at(1,"FROM")) return dml(w.includes("WHERE") ? "delete-filtered" : "delete-unfiltered", !w.includes("WHERE"));
  return unknown;
}
function inspect(sql: string, policy: Policy): DialectInspection {
  try {
    const batches = scan(sql, policy);
    const statements: DialectStatement[] = [];
    let offset = 0, line = 1, column = 1;
    for (const tokens of batches) {
      const start = tokens[0]!.start;
      while (offset < start) {
        const ch = sql[offset++]!;
        if (ch === "\r") { line++; column = 1; }
        else if (ch === "\n") { if (sql[offset-2] !== "\r") line++; column = 1; }
        else column++;
      }
      statements.push({ ...classify(tokens, policy.family), span: { start, end: tokens.at(-1)!.end }, line, column, executable: false });
    }
    const unsupported = statements.some(s => s.kind === "unsupported");
    return { family: policy.family, status: unsupported ? "unsupported" : "partial", reason: unsupported ? "UNKNOWN_CONSTRUCT" : "STATIC_CLASSIFICATION_ONLY", statements, executable: false };
  } catch (e) {
    return { family: policy.family, status: e instanceof LexicalError ? e.status : "unsupported",
      reason: e instanceof LexicalError ? e.message : "ANALYSIS_BLOCKED", statements: [], executable: false };
  }
}
// Separate adapter entry points. Shared scanner deliberately refuses mode-dependent constructs.
export const inspectMysql = (sql: string) => inspect(sql, mysqlPolicy);
export const inspectMariaDb = (sql: string) => inspect(sql, mariaPolicy);
export const inspectSqlite = (sql: string) => inspect(sql, sqlitePolicy);
