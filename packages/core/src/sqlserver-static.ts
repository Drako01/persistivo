import { splitSqlServerBatches } from "./sqlserver-batches.js";

type Token = { kind: "word" | "identifier" | "literal" | "symbol"; text: string };
function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const push = (kind: Token["kind"], text: string) => {
    if (tokens.length >= 100000) throw Error("TSQL_TOKEN_LIMIT");
    tokens.push({ kind, text });
  };
  while (i < source.length) {
    const c = source[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (source.startsWith("--", i)) {
      while (i < source.length && !/[\r\n]/.test(source[i]!)) i++;
      continue;
    }
    if (source.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < source.length && depth) {
        if (source.startsWith("/*", i)) { depth++; i += 2; }
        else if (source.startsWith("*/", i)) { depth--; i += 2; }
        else i++;
      }
      if (depth) throw Error("TSQL_UNTERMINATED_SOURCE");
      continue;
    }
    if (c === "'" || c === '"' || c === "[") {
      const close = c === "[" ? "]" : c;
      let closed = false;
      i++;
      while (i < source.length) {
        if (source[i++] === close) {
          if (source[i] === close) i++;
          else { closed = true; break; }
        }
      }
      if (!closed) throw Error("TSQL_UNTERMINATED_SOURCE");
      push(c === "'" ? "literal" : "identifier", "");
      continue;
    }
    if (/[A-Za-z_@#]/.test(c)) {
      const start = i++;
      while (i < source.length && /[A-Za-z0-9_@$#]/.test(source[i]!)) i++;
      push("word", source.slice(start, i).toUpperCase());
      continue;
    }
    push("symbol", c);
    i++;
  }
  return tokens;
}

const blocked = new Set([
  "EXEC", "EXECUTE", "SP_EXECUTESQL", "OPENROWSET", "OPENDATASOURCE",
  "OPENQUERY", "BULK", "USE", "GRANT", "DENY", "REVOKE", "DBCC", "BACKUP",
  "RESTORE", "PROCEDURE", "PROC", "TRIGGER", "FUNCTION", "ASSEMBLY",
  "LOGIN", "EXTERNAL", "KILL", "SHUTDOWN", "MERGE",
]);
const types = new Set(["BIGINT", "INT", "SMALLINT", "TINYINT", "BIT", "DECIMAL", "NUMERIC",
  "MONEY", "SMALLMONEY", "FLOAT", "REAL", "DATE", "DATETIME", "DATETIME2",
  "DATETIMEOFFSET", "TIME", "CHAR", "VARCHAR", "NCHAR", "NVARCHAR", "BINARY",
  "VARBINARY", "UNIQUEIDENTIFIER", "XML", "ROWVERSION"]);
function classify(tokens: readonly Token[]) {
  const words = tokens.map((t) => t.kind === "word" ? t.text : "");
  const has = (word: string) => words.includes(word);
  const head = words[0], second = words[1];
  const features = ["PRIMARY", "FOREIGN", "UNIQUE", "CHECK", "DEFAULT", "IDENTITY",
    "REFERENCES", "NULL", "ONLINE", "TRANSACTION"].filter(has);
  const declaredTypes = [...new Set(words.filter((w) => types.has(w)))].sort();
  if (words.some((w) => blocked.has(w) || w.startsWith("XP_") || w.startsWith("#")))
    return { kind: "unsupported", risk: "unknown", features, declaredTypes };
  let kind = "unknown", risk = "unknown";
  if (head === "CREATE" && (second === "TABLE" || second === "INDEX" ||
      (second === "UNIQUE" && words[2] === "INDEX"))) {
    kind = second === "TABLE" ? "create-table" : "create-index";
    risk = "schema-change";
  } else if (head === "ALTER" && second === "TABLE") {
    kind = "alter-table"; risk = has("DROP") || has("ALTER") ? "potentially-destructive" : "schema-change";
  } else if ((head === "DROP" && ["TABLE", "INDEX"].includes(second ?? "")) ||
      (head === "TRUNCATE" && second === "TABLE")) {
    kind = head === "TRUNCATE" ? "truncate-table" : second === "TABLE" ? "drop-table" : "drop-index";
    risk = "potentially-destructive";
  } else if (["INSERT", "UPDATE", "DELETE"].includes(head ?? "")) {
    kind = head!.toLowerCase();
    risk = head === "INSERT" ? "data-change" : "potentially-destructive";
  } else if ((head === "BEGIN" && ["TRAN", "TRANSACTION"].includes(second ?? "")) ||
      head === "COMMIT" || head === "ROLLBACK") {
    kind = "transaction-control";
  }
  return { kind, risk, features, declaredTypes };
}

/** Lexical risk hints only, not a grammar proof or an executable plan. */
export function inspectSqlServerStatic(sql: string) {
  return splitSqlServerBatches(sql).map((batch) => {
    const tokens = tokenize(sql.slice(batch.start, batch.end));
    const statements = [];
    let start = 0, depth = 0;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      if (t.kind !== "symbol") continue;
      if (t.text === "(") { if (++depth > 64) throw Error("TSQL_GROUP_LIMIT"); }
      else if (t.text === ")") { if (--depth < 0) throw Error("TSQL_UNBALANCED_GROUP"); }
      else if (t.text === ";" && depth === 0) {
        if (i > start) statements.push(classify(tokens.slice(start, i)));
        start = i + 1;
      }
      if (statements.length > 10000) throw Error("TSQL_STATEMENT_LIMIT");
    }
    if (depth !== 0) throw Error("TSQL_UNBALANCED_GROUP");
    if (start < tokens.length) statements.push(classify(tokens.slice(start)));
    return { ...batch, statements };
  });
}
