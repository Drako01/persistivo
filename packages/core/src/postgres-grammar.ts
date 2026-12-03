import { inspectPostgres, type Span } from "./lexical.js";
import type { DialectFeature } from "./relational-lexical.js";

type Token = {
  kind: "word" | "quoted" | "number" | "symbol" | "literal";
  value: string;
  start: number;
  end: number;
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
  | "reindex"
  | "reindex-concurrently"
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
export type PostgresReference = {
  role: "defines" | "reads" | "mutates" | "drops";
  span: Span;
  objectKind?: "index" | "sequence";
};
export type StatementSummary = {
  kind: StatementKind;
  span: Span;
  line: number;
  column: number;
  references?: PostgresReference[];
  features?: DialectFeature[];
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
      const start = i++;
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
      result.push({ kind: "literal", value: "", start, end: i });
      continue;
    }
    if (c === '"') {
      const start = i++;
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
      result.push({ kind: "quoted", value, start, end: i });
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      const start = i++;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i]!)) i++;
      const value = input.slice(start, i);
      if (value.length > 63) throw new Error("IDENTIFIER_LIMIT");
      result.push({ kind: "word", value: value.toLowerCase(), start, end: i });
      continue;
    }
    if (/[0-9]/.test(c)) {
      const start = i++;
      while (i < input.length && /[0-9]/.test(input[i]!)) i++;
      if (i - start > 9) throw new Error("NUMBER_LIMIT");
      result.push({
        kind: "number",
        value: input.slice(start, i),
        start,
        end: i,
      });
      continue;
    }
    if ("(),.;=+-[]".includes(c)) {
      result.push({ kind: "symbol", value: c, start: i, end: i + 1 });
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
  readonly references: PostgresReference[] = [];
  readonly features = new Set<DialectFeature>();
  constructor(
    private readonly input: Token[],
    private readonly offset: number,
  ) {}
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
  private qualified(
    role?: PostgresReference["role"],
    objectKind?: PostgresReference["objectKind"],
  ): void {
    const start = this.input[this.cursor]?.start;
    this.identifier();
    if (this.symbol(".")) this.identifier();
    if (role && start !== undefined)
      this.references.push({
        role,
        ...(objectKind ? { objectKind } : {}),
        span: {
          start: start + this.offset,
          end: this.input[this.cursor - 1]!.end + this.offset,
        },
      });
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
    if (
      t.value === "varchar" ||
      t.value === "character" ||
      t.value === "char"
    ) {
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
    if (this.keyword("collate")) {
      this.qualified();
      this.features.add("collation");
    }
    if (this.keyword("default")) {
      this.scalar();
      this.features.add("default");
    }
    if (this.keyword("not")) {
      this.require(this.keyword("null"));
      this.features.add("not-null");
    } else this.keyword("null");
    if (this.keyword("primary")) {
      this.require(this.keyword("key"));
      this.features.add("primary-key");
      this.deferredConstraint();
    } else if (this.keyword("unique")) {
      this.features.add("unique");
      this.uniqueNulls();
      this.deferredConstraint();
    } else if (this.keyword("references")) {
      this.features.add("foreign-key");
      this.foreignReference(1, false);
    } else if (this.keyword("check")) {
      this.features.add("check");
      this.checkPredicate();
    }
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
  private deferredConstraint(): void {
    if (this.keyword("deferrable")) {
      this.features.add("deferred-constraint");
      if (this.keyword("initially"))
        this.require(this.keyword("deferred") || this.keyword("immediate"));
    } else if (
      this.input[this.cursor]?.kind === "word" &&
      this.input[this.cursor]?.value === "not" &&
      this.input[this.cursor + 1]?.kind === "word" &&
      this.input[this.cursor + 1]?.value === "deferrable"
    ) {
      this.cursor += 2;
      if (this.keyword("initially")) this.require(this.keyword("immediate"));
    }
  }
  private uniqueNulls(): void {
    if (this.keyword("nulls")) {
      if (this.keyword("not")) this.features.add("nulls-not-distinct");
      this.require(this.keyword("distinct"));
    }
  }
  private foreignReference(arity: number, allowNotValid: boolean): void {
    this.qualified("reads");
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
      this.features.add("referential-action");
      if (this.keyword("set"))
        this.require(this.keyword("null") || this.keyword("default"));
      else if (this.keyword("no")) this.require(this.keyword("action"));
      else this.require(this.keyword("cascade") || this.keyword("restrict"));
    }
    this.deferredConstraint();
    if (allowNotValid && this.keyword("not")) {
      this.require(this.keyword("valid"));
      this.features.add("constraint-not-valid");
    }
  }
  private checkPredicate(): void {
    this.require(this.symbol("("));
    this.identifier();
    this.require(this.keyword("is"));
    this.keyword("not");
    this.require(this.keyword("null"));
    this.require(this.symbol(")"));
  }
  private constraint(named = true): void {
    if (named) this.identifier();
    if (this.keyword("primary")) {
      this.require(this.keyword("key"));
      this.features.add("primary-key");
      if (this.columnList() > 1) this.features.add("composite-key");
      this.deferredConstraint();
    } else if (this.keyword("unique")) {
      this.features.add("unique");
      this.uniqueNulls();
      if (this.columnList() > 1) this.features.add("composite-key");
      this.deferredConstraint();
    } else if (this.keyword("foreign")) {
      this.require(this.keyword("key"));
      this.features.add("foreign-key");
      const arity = this.columnList();
      if (arity > 1) this.features.add("composite-key");
      this.require(this.keyword("references"));
      this.foreignReference(arity, true);
    } else if (this.keyword("check")) {
      this.features.add("check");
      this.checkPredicate();
      if (this.keyword("not")) {
        this.require(this.keyword("valid"));
        this.features.add("constraint-not-valid");
      }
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
  private nullPredicate(): { column: string; negated: boolean } | null {
    if (!this.keyword("where")) return null;
    const column = this.identifier();
    this.require(this.keyword("is"));
    const negated = this.keyword("not");
    this.require(this.keyword("null"));
    this.features.add("filter");
    return { column, negated };
  }
  private index(concurrent: boolean): StatementKind {
    if (this.keyword("if")) {
      this.require(this.keyword("not"));
      this.require(this.keyword("exists"));
    }
    const indexStart = this.input[this.cursor]?.start;
    this.identifier();
    const indexEnd = this.input[this.cursor - 1]!.end;
    this.require(this.keyword("on"));
    const qualifiedTable = this.input[this.cursor + 1]?.value === ".";
    if (!qualifiedTable && indexStart !== undefined)
      this.references.push({
        role: "defines",
        objectKind: "index",
        span: { start: indexStart + this.offset, end: indexEnd + this.offset },
      });
    // Without a catalog/search path, a schema-qualified table's index cannot
    // be bound to an unqualified reference to that index.
    if (qualifiedTable) this.features.add("dependency-scope-unknown");
    this.qualified("mutates");
    if (this.columnList(true) > 1) this.features.add("composite-key");
    this.end();
    return concurrent ? "create-index-concurrently" : "create-index";
  }
  parse(): StatementKind {
    if (this.keyword("alter")) {
      this.require(this.keyword("table"));
      this.qualified("mutates");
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
        if (kind === "rename-table") {
          const source = this.references.pop()!;
          this.require(
            !this.input.some((t) => t.kind === "symbol" && t.value === "."),
          );
          this.references.push({ ...source, role: "drops" });
          this.qualified("defines");
        } else this.identifier();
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
          this.features.add("type-change");
          if (this.keyword("collate")) {
            this.qualified();
            this.features.add("collation");
          }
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
      this.qualified("mutates");
      this.require(this.keyword("set"));
      const assigned = new Set<string>();
      do {
        assigned.add(this.identifier());
        this.require(this.symbol("="));
        this.scalar();
      } while (this.symbol(","));
      const filtered = this.nullPredicate();
      if (filtered && !filtered.negated && assigned.has(filtered.column))
        this.features.add("backfill");
      this.end();
      return filtered ? "update-null-filtered" : "update-unfiltered";
    }
    if (this.keyword("delete")) {
      this.require(this.keyword("from"));
      this.qualified("mutates");
      const filtered = this.nullPredicate();
      this.end();
      return filtered ? "delete-null-filtered" : "delete-unfiltered";
    }
    if (this.keyword("create")) {
      const unique = this.keyword("unique");
      if (this.keyword("index")) {
        if (unique) this.features.add("unique");
        return this.index(this.keyword("concurrently"));
      }
      this.require(!unique && this.keyword("table"));
      if (this.keyword("if")) {
        this.require(this.keyword("not"));
        this.require(this.keyword("exists"));
      }
      this.qualified("defines");
      this.require(this.symbol("("));
      const columns = new Set<string>();
      do {
        if (this.keyword("constraint")) this.constraint();
        else if (
          this.input[this.cursor]?.kind === "word" &&
          ["primary", "unique", "foreign", "check"].includes(
            this.input[this.cursor]!.value,
          )
        )
          this.constraint(false);
        else {
          const name = this.column();
          this.require(!columns.has(name));
          columns.add(name);
        }
      } while (this.symbol(","));
      this.require(columns.size > 0);
      this.require(this.symbol(")"));
      this.end();
      return "create-table";
    }
    if (this.keyword("reindex")) {
      this.require(this.keyword("index"));
      const concurrent = this.keyword("concurrently");
      this.qualified("mutates", "index");
      this.end();
      return concurrent ? "reindex-concurrently" : "reindex";
    }
    if (this.keyword("drop")) {
      if (this.keyword("index")) {
        const concurrent = this.keyword("concurrently");
        if (this.keyword("if")) this.require(this.keyword("exists"));
        do {
          this.qualified("drops", "index");
        } while (this.symbol(","));
        if (!this.keyword("cascade")) this.keyword("restrict");
        this.end();
        return concurrent ? "drop-index-concurrently" : "drop-index";
      }
      this.require(this.keyword("table"));
      if (this.keyword("if")) this.require(this.keyword("exists"));
      do {
        this.qualified("drops");
      } while (this.symbol(","));
      if (!this.keyword("cascade")) this.keyword("restrict");
      this.end();
      return "drop-table";
    }
    if (this.keyword("truncate")) {
      this.keyword("table");
      do {
        this.qualified("mutates");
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
    let references: PostgresReference[] = [];
    let features: DialectFeature[] = [];
    try {
      const parser = new Parser(
        tokens(sql.slice(span.start, span.end)),
        span.start,
      );
      kind = parser.parse();
      if (kind !== "unsupported") {
        references = parser.references;
        features = [...parser.features];
      }
    } catch {
      /* Unknown input remains explicitly unsupported, never executable. */
    }
    statements.push({
      kind,
      span,
      line,
      column,
      ...(references.length ? { references } : {}),
      ...(features.length ? { features } : {}),
    });
  }
  return {
    statements,
    status: statements.some((s) => s.kind === "unsupported")
      ? "unsupported"
      : "partial",
    executable: false,
  };
}
