import { inspectPostgres, type Span } from "./lexical.js";

type Token = {
  kind: "word" | "quoted" | "number" | "symbol" | "literal";
  value: string;
};
export type StatementKind =
  | "create-table"
  | "drop-table"
  | "truncate"
  | "drop-column"
  | "add-column"
  | "alter-type"
  | "set-not-null"
  | "drop-not-null"
  | "drop-constraint"
  | "add-constraint"
  | "validate-constraint"
  | "create-index"
  | "create-index-concurrently"
  | "drop-index"
  | "drop-index-concurrently"
  | "update-unfiltered"
  | "delete-unfiltered"
  | "set-default"
  | "drop-default"
  | "rename-table"
  | "rename-column"
  | "rename-constraint"
  | "update-null-filtered"
  | "delete-null-filtered"
  | "unsupported";
export type StatementSummary = {
  kind: StatementKind;
  span: Span;
  line: number;
  column: number;
};
export type GrammarReport = {
  statements: StatementSummary[];
  status: "partial" | "unsupported" | "malformed";
  executable: false;
};

function tokens(input: string): Token[] {
  const result: Token[] = [];
  let i = 0;
  while (i < input.length) {
    if (result.length >= 20000) throw new Error("TOKEN_LIMIT");
    const c = input[i]!;
    if (/[ \t\r\n\f]/.test(c)) {
      i++;
      continue;
    }
    if (input.startsWith("--", i)) {
      while (i < input.length && !/[\r\n]/.test(input[i]!)) i++;
      continue;
    }
    if (input.startsWith("/*", i)) {
      i += 2;
      let depth = 1;
      while (i < input.length && depth) {
        if (input.startsWith("/*", i)) {
          depth++;
          i += 2;
        } else if (input.startsWith("*/", i)) {
          depth--;
          i += 2;
        } else i++;
      }
      if (depth) throw new Error("OPEN_COMMENT");
      continue;
    }
    if (c === "'") {
      i++;
      let closed = false;
      while (i < input.length) {
        const next = input[i++]!;
        if (next === "\\") throw new Error("AMBIGUOUS_STRING");
        if (next === "'") {
          if (input[i] === "'") i++;
          else {
            closed = true;
            break;
          }
        }
      }
      if (!closed) throw new Error("OPEN_STRING");
      result.push({ kind: "literal", value: "" });
      continue;
    }
    if (c === '"') {
      i++;
      let value = "";
      let closed = false;
      while (i < input.length) {
        const next = input[i++]!;
        if (next === '"') {
          if (input[i] === '"') {
            value += '"';
            i++;
          } else {
            closed = true;
            break;
          }
        } else value += next;
        if (value.length > 63) throw new Error("IDENTIFIER_LIMIT");
      }
      if (!closed || !value || new TextEncoder().encode(value).length > 63)
        throw new Error("IDENTIFIER");
      result.push({ kind: "quoted", value });
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      const start = i++;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i]!)) i++;
      const value = input.slice(start, i);
      if (value.length > 63) throw new Error("IDENTIFIER_LIMIT");
      result.push({ kind: "word", value: value.toLowerCase() });
      continue;
    }
    if (/[0-9]/.test(c)) {
      const start = i++;
      while (i < input.length && /[0-9]/.test(input[i]!)) i++;
      if (i - start > 9) throw new Error("NUMBER_LIMIT");
      result.push({ kind: "number", value: input.slice(start, i) });
      continue;
    }
    if ("(),.;=+-[]".includes(c)) {
      result.push({ kind: "symbol", value: c });
      i++;
      continue;
    }
    // Strings, operators, expressions, and dialect features outside the grammar are unsupported.
    throw new Error("UNSUPPORTED_TOKEN");
  }
  return result;
}

const reserved = new Set([
  "create",
  "table",
  "drop",
  "truncate",
  "select",
  "from",
  "where",
  "null",
  "not",
  "primary",
  "key",
  "unique",
  "constraint",
  "check",
  "references",
  "default",
  "if",
  "exists",
  "cascade",
  "restrict",
  "order",
  "group",
  "user",
  "current_user",
  "returning",
  "as",
  "with",
  "and",
  "or",
  "foreign",
  "on",
  "delete",
  "update",
  "insert",
  "into",
  "values",
  "alter",
]);
const scalarTypes = new Set([
  "smallint",
  "integer",
  "bigint",
  "int",
  "int2",
  "int4",
  "int8",
  "text",
  "boolean",
  "bool",
  "date",
  "uuid",
  "bytea",
  "real",
  "json",
  "jsonb",
]);
class Parser {
  private cursor = 0;
  constructor(private readonly input: Token[]) {}
  private keyword(value: string): boolean {
    const t = this.input[this.cursor];
    if (t?.kind !== "word" || t.value !== value) return false;
    this.cursor++;
    return true;
  }
  private symbol(value: string): boolean {
    const t = this.input[this.cursor];
    if (t?.kind !== "symbol" || t.value !== value) return false;
    this.cursor++;
    return true;
  }
  private require(ok: boolean): void {
    if (!ok) throw new Error("UNSUPPORTED_GRAMMAR");
  }
  private identifier(): string {
    const t = this.input[this.cursor++];
    if (
      !t ||
      (t.kind !== "quoted" && (t.kind !== "word" || reserved.has(t.value)))
    )
      throw new Error("IDENTIFIER");
    return t.value;
  }
  private qualified(): void {
    this.identifier();
    if (this.symbol(".")) this.identifier();
  }
  private number(max: number, min = 1): number {
    const t = this.input[this.cursor++];
    const n = Number(t?.value);
    this.require(
      t?.kind === "number" && Number.isInteger(n) && n >= min && n <= max,
    );
    return n;
  }
  private dataType(): void {
    this.baseType();
    let dimensions = 0;
    while (this.symbol("[")) {
      this.require(++dimensions <= 6 && this.symbol("]"));
    }
  }
  private baseType(): void {
    const t = this.input[this.cursor++];
    if (t?.kind !== "word") throw new Error("TYPE");
    if (scalarTypes.has(t.value)) return;
    if (t.value === "double") {
      this.require(this.keyword("precision"));
      return;
    }
    if (t.value === "timestamp" || t.value === "time") {
      if (this.symbol("(")) {
        this.number(6, 0);
        this.require(this.symbol(")"));
      }
      if (this.keyword("with") || this.keyword("without")) {
        this.require(this.keyword("time"));
        this.require(this.keyword("zone"));
      }
      return;
    }
    if (
      ["timestamptz", "timetz", "serial", "bigserial", "smallserial"].includes(
        t.value,
      )
    )
      return;
    if (t.value === "varchar" || t.value === "character") {
      if (t.value === "character") this.keyword("varying");
      if (this.symbol("(")) {
        this.number(10485760);
        this.require(this.symbol(")"));
      }
      return;
    }
    if (t.value === "numeric" || t.value === "decimal") {
      if (this.symbol("(")) {
        const precision = this.number(1000);
        if (this.symbol(",")) this.number(precision, 0);
        this.require(this.symbol(")"));
      }
      return;
    }
    throw new Error("TYPE");
  }
  private column(): string {
    const name = this.identifier();
    this.dataType();
    if (this.keyword("default")) this.scalar();
    if (this.keyword("not")) this.require(this.keyword("null"));
    else this.keyword("null");
    if (this.keyword("primary")) this.require(this.keyword("key"));
    else this.keyword("unique");
    return name;
  }
  private end(): void {
    this.symbol(";");
    this.require(this.cursor === this.input.length);
  }
  private columnList(index = false): number {
    this.require(this.symbol("("));
    const names = new Set<string>();
    do {
      const name = this.identifier();
      this.require(!names.has(name));
      names.add(name);
      if (index) {
        if (!this.keyword("asc")) this.keyword("desc");
        if (this.keyword("nulls"))
          this.require(this.keyword("first") || this.keyword("last"));
      }
    } while (this.symbol(","));
    this.require(this.symbol(")"));
    return names.size;
  }
  private constraint(): void {
    this.identifier();
    if (this.keyword("primary")) {
      this.require(this.keyword("key"));
      this.columnList();
    } else if (this.keyword("unique")) this.columnList();
    else if (this.keyword("foreign")) {
      this.require(this.keyword("key"));
      const arity = this.columnList();
      this.require(this.keyword("references"));
      this.qualified();
      this.require(this.columnList() === arity);
      const actions = new Set<string>();
      while (this.keyword("on")) {
        const action = this.keyword("delete")
          ? "delete"
          : this.keyword("update")
            ? "update"
            : "";
        this.require(Boolean(action) && !actions.has(action));
        actions.add(action);
        if (this.keyword("set"))
          this.require(this.keyword("null") || this.keyword("default"));
        else if (this.keyword("no")) this.require(this.keyword("action"));
        else this.require(this.keyword("cascade") || this.keyword("restrict"));
      }
      if (this.keyword("not")) this.require(this.keyword("valid"));
    } else throw new Error("CONSTRAINT_UNSUPPORTED");
  }
  private scalar(): void {
    const signed = this.symbol("-") || this.symbol("+");
    const t = this.input[this.cursor++];
    if (t?.kind === "number") {
      if (this.symbol(".")) this.number(999999999, 0);
      return;
    }
    this.require(
      !signed &&
        (t?.kind === "literal" ||
          (t?.kind === "word" && ["null", "true", "false"].includes(t.value))),
    );
  }
  private nullPredicate(): boolean {
    if (!this.keyword("where")) return false;
    this.identifier();
    this.require(this.keyword("is"));
    this.keyword("not");
    this.require(this.keyword("null"));
    return true;
  }
  private index(concurrent: boolean): StatementKind {
    if (this.keyword("if")) {
      this.require(this.keyword("not"));
      this.require(this.keyword("exists"));
    }
    this.identifier();
    this.require(this.keyword("on"));
    this.qualified();
    this.columnList(true);
    this.end();
    return concurrent ? "create-index-concurrently" : "create-index";
  }
  parse(): StatementKind {
    if (this.keyword("alter")) {
      this.require(this.keyword("table"));
      this.qualified();
      let kind: StatementKind;
      if (this.keyword("rename")) {
        if (this.keyword("to")) kind = "rename-table";
        else {
          kind = this.keyword("constraint")
            ? "rename-constraint"
            : "rename-column";
          if (kind === "rename-column") this.keyword("column");
          this.identifier();
          this.require(this.keyword("to"));
        }
        this.identifier();
      } else if (this.keyword("drop")) {
        if (this.keyword("constraint")) {
          kind = "drop-constraint";
        } else {
          this.keyword("column");
          kind = "drop-column";
        }
        if (this.keyword("if")) this.require(this.keyword("exists"));
        this.identifier();
        if (!this.keyword("cascade")) this.keyword("restrict");
      } else if (this.keyword("add")) {
        if (this.keyword("constraint")) {
          this.constraint();
          kind = "add-constraint";
        } else {
          this.keyword("column");
          this.column();
          kind = "add-column";
        }
      } else if (this.keyword("validate")) {
        this.require(this.keyword("constraint"));
        this.identifier();
        kind = "validate-constraint";
      } else {
        this.require(this.keyword("alter"));
        this.keyword("column");
        this.identifier();
        if (this.keyword("type")) {
          this.dataType();
          kind = "alter-type";
        } else if (this.keyword("set")) {
          if (this.keyword("default")) {
            this.scalar();
            kind = "set-default";
          } else {
            this.require(this.keyword("not"));
            this.require(this.keyword("null"));
            kind = "set-not-null";
          }
        } else {
          this.require(this.keyword("drop"));
          if (this.keyword("default")) kind = "drop-default";
          else {
            this.require(this.keyword("not"));
            this.require(this.keyword("null"));
            kind = "drop-not-null";
          }
        }
      }
      this.end();
      return kind;
    }
    if (this.keyword("update")) {
      this.qualified();
      this.require(this.keyword("set"));
      do {
        this.identifier();
        this.require(this.symbol("="));
        this.scalar();
      } while (this.symbol(","));
      const filtered = this.nullPredicate();
      this.end();
      return filtered ? "update-null-filtered" : "update-unfiltered";
    }
    if (this.keyword("delete")) {
      this.require(this.keyword("from"));
      this.qualified();
      const filtered = this.nullPredicate();
      this.end();
      return filtered ? "delete-null-filtered" : "delete-unfiltered";
    }
    if (this.keyword("create")) {
      const unique = this.keyword("unique");
      if (this.keyword("index"))
        return this.index(this.keyword("concurrently"));
      this.require(!unique && this.keyword("table"));
      if (this.keyword("if")) {
        this.require(this.keyword("not"));
        this.require(this.keyword("exists"));
      }
      this.qualified();
      this.require(this.symbol("("));
      const columns = new Set<string>();
      do {
        const name = this.column();
        this.require(!columns.has(name));
        columns.add(name);
      } while (this.symbol(","));
      this.require(this.symbol(")"));
      this.end();
      return "create-table";
    }
    if (this.keyword("drop")) {
      if (this.keyword("index")) {
        const concurrent = this.keyword("concurrently");
        if (this.keyword("if")) this.require(this.keyword("exists"));
        do {
          this.qualified();
        } while (this.symbol(","));
        if (!this.keyword("cascade")) this.keyword("restrict");
        this.end();
        return concurrent ? "drop-index-concurrently" : "drop-index";
      }
      this.require(this.keyword("table"));
      if (this.keyword("if")) this.require(this.keyword("exists"));
      do {
        this.qualified();
      } while (this.symbol(","));
      if (!this.keyword("cascade")) this.keyword("restrict");
      this.end();
      return "drop-table";
    }
    if (this.keyword("truncate")) {
      this.keyword("table");
      do {
        this.qualified();
      } while (this.symbol(","));
      if (this.keyword("restart") || this.keyword("continue"))
        this.require(this.keyword("identity"));
      if (!this.keyword("cascade")) this.keyword("restrict");
      this.end();
      return "truncate";
    }
    return "unsupported";
  }
}

// Only categories and locations leave this module. Recognition is not server validation.
export function summarizeGrammar(
  sql: string,
  lexical = inspectPostgres(sql),
): GrammarReport {
  if (lexical.status !== "partial")
    return { statements: [], status: lexical.status, executable: false };
  const statements: StatementSummary[] = [];
  let line = 1;
  let column = 1;
  let cursor = 0;
  for (const span of lexical.spans) {
    while (cursor < span.start) {
      const ch = sql[cursor++]!;
      if (ch === "\r") {
        line++;
        column = 1;
      } else if (ch === "\n") {
        if (sql[cursor - 2] !== "\r") line++;
        column = 1;
      } else column++;
    }
    let kind: StatementKind = "unsupported";
    try {
      kind = new Parser(tokens(sql.slice(span.start, span.end))).parse();
    } catch {
      /* Unknown input remains explicitly unsupported, never executable. */
    }
    statements.push({ kind, span, line, column });
  }
  return {
    statements,
    status: statements.some((s) => s.kind === "unsupported")
      ? "unsupported"
      : "partial",
    executable: false,
  };
}
