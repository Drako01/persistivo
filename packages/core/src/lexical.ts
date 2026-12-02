import { limits } from "./migrations.js";

export type Span = { start: number; end: number };
export type Inspection = {
  status: "partial" | "unsupported" | "malformed";
  spans: Span[];
  reason: string;
  executable: false;
};

// UTF-16 offsets, end exclusive. Lexical boundaries are NOT a SQL grammar or execution plan.
export function inspectPostgres(sql: string): Inspection {
  const spans: Span[] = [];
  const result = (
    status: Inspection["status"],
    reason: string,
  ): Inspection => ({
    status,
    spans: status === "partial" ? spans : [],
    reason,
    executable: false,
  });
  if (sql.length > limits.bytes) return result("unsupported", "INPUT_LIMIT");
  if (sql.includes("\0")) return result("malformed", "NUL");
  let i = 0;
  let start = -1;
  let tokens = 0;
  while (i < sql.length) {
    const c = sql[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (sql.startsWith("--", i)) {
      i += 2;
      while (i < sql.length && sql[i] !== "\n" && sql[i] !== "\r") i++;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      i += 2;
      let depth = 1;
      while (i < sql.length && depth > 0) {
        if (sql.startsWith("/*", i)) {
          depth++;
          i += 2;
          if (depth > 64) return result("unsupported", "COMMENT_DEPTH");
        } else if (sql.startsWith("*/", i)) {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      if (depth !== 0) return result("malformed", "OPEN_COMMENT");
      continue;
    }
    if (c === "\\") return result("unsupported", "CLIENT_COMMAND");
    if (c === ";") {
      if (start >= 0) spans.push({ start, end: i + 1 });
      if (spans.length > 10000) return result("unsupported", "STATEMENT_LIMIT");
      start = -1;
      i++;
      continue;
    }
    if (start < 0) start = i;
    const escaped = (c === "E" || c === "e") && sql[i + 1] === "'";
    if (c === "'" || c === '"' || escaped) {
      const quote = escaped ? "'" : c;
      if (escaped) i++;
      i++;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "\\" && quote === "'") {
          if (!escaped) return result("unsupported", "AMBIGUOUS_STRING_ESCAPE");
          i += 2;
        } else if (sql[i] === quote) {
          if (sql[i + 1] === quote) {
            i += 2;
          } else {
            i++;
            closed = true;
            break;
          }
        } else {
          i++;
        }
      }
      if (!closed) return result("malformed", "OPEN_QUOTE");
      continue;
    }
    if (c === "$") {
      const tag = /^\$(?:[a-zA-Z_][a-zA-Z0-9_]{0,127})?\$/.exec(
        sql.slice(i, i + 130),
      )?.[0];
      if (!tag) return result("unsupported", "DOLLAR_SYNTAX");
      const end = sql.indexOf(tag, i + tag.length);
      if (end < 0) return result("malformed", "OPEN_DOLLAR_QUOTE");
      i = end + tag.length;
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      const from = i++;
      while (i < sql.length && /[a-zA-Z0-9_$]/.test(sql[i]!)) i++;
      const word = sql.slice(from, i).toUpperCase();
      // Conservative exclusions: client data blocks, procedural bodies and session-dependent syntax.
      if (
        ["COPY", "ATOMIC", "STANDARD_CONFORMING_STRINGS", "DO"].includes(word)
      ) {
        return result("unsupported", "COMPLEX_CONSTRUCT");
      }
      tokens++;
      if (tokens > 500000) return result("unsupported", "TOKEN_LIMIT");
      continue;
    }
    if (c.charCodeAt(0) > 127) return result("unsupported", "NON_ASCII_TOKEN");
    i++;
  }
  if (start >= 0) spans.push({ start, end: sql.length });
  if (spans.length > 10000) return result("unsupported", "STATEMENT_LIMIT");
  return result("partial", "LEXICAL_ONLY");
}
