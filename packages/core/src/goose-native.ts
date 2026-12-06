import { inspectPostgres } from "./lexical.js";
import { inspectSqlServerStatic } from "./sqlserver-static.js";
import { resolveEngine, type EngineFamily } from "./engine-registry.js";
import { summarizeGrammar } from "./postgres-grammar.js";
import { staticRisks } from "./risk-rules.js";
import { limits } from "./migrations.js";
import { sqlPath, frameworkId } from "./framework-manifest.js";
export function gooseVersion(path: string) {
  const name = sqlPath(path).split("/").at(-1)!;
  const m = /^([0-9]{1,18})_[A-Za-z0-9_-]+\.sql$/.exec(name);
  if (!m) throw Error("UNSUPPORTED_GOOSE_PATH");
  return frameworkId(BigInt(m[1]!).toString());
}
// Strict transactional subset: one Up and one Down at top-level boundaries.
// Any additional native directive or ambiguous lexical boundary blocks review.
function splitGooseSections(sql: string) {
  if (sql.length > limits.bytes || sql.includes("\0"))
    throw Error("INVALID_GOOSE_SOURCE");
  const matches = [...sql.matchAll(/^[ \t]*--[ \t]+\+goose\b[^\r\n]*/gm)];
  if (
    matches.length !== 2 ||
    matches[0]![0].trim() !== "-- +goose Up" ||
    matches[1]![0].trim() !== "-- +goose Down"
  )
    throw Error("UNSUPPORTED_GOOSE_DIRECTIVE");
  const a = matches[0]!,
    b = matches[1]!;
  if (
    a.index === undefined ||
    b.index === undefined ||
    sql.slice(0, a.index).trim() !== ""
  )
    throw Error("UNSUPPORTED_GOOSE_PREAMBLE");
  const upStart = a.index + a[0].length,
    downStart = b.index + b[0].length;
  return [
    { text: sql.slice(upStart, b.index), start: upStart },
    { text: sql.slice(downStart), start: downStart },
  ] as const;
}

export function parseGooseSections(sql: string) {
  const sections = splitGooseSections(sql).map(({ text, start }) => {
    const lexical = inspectPostgres(text);
    if (
      lexical.status !== "partial" ||
      !lexical.spans.length ||
      lexical.spans.some((s) => text[s.end - 1] !== ";")
    )
      throw Error("UNSUPPORTED_GOOSE_SECTION");
    return { text, start, lexical };
  });
  return { up: sections[0]!, down: sections[1]! };
}
/** Native phase boundaries are validated with the declared engine's own
 * lexer. Ambiguous delimiters or procedural directives remain unsupported. */
export function parseGooseDialectSections(
  sql: string,
  family: EngineFamily | "sqlserver",
) {
  if (family === "postgresql") return parseGooseSections(sql);
  if (family === "sqlserver") {
    const sections = splitGooseSections(sql).map(({ text, start }) => {
      const batches = inspectSqlServerStatic(text);
      if (
        batches.length !== 1 ||
        !batches[0]!.statements.length ||
        batches[0]!.statements.some(
          (statement) =>
            statement.kind === "unsupported" ||
            !/^\s*;/.test(text.slice(statement.span.end)),
        )
      )
        throw Error("UNSUPPORTED_GOOSE_SECTION");
      return { text, start };
    });
    return { up: sections[0]!, down: sections[1]! };
  }
  const adapter = resolveEngine(family);
  const sections = splitGooseSections(sql).map(({ text, start }) => {
    const inspection = adapter.inspect(text);
    if (
      inspection.status !== "partial" ||
      !inspection.statements.length ||
      inspection.statements.some((s) => text[s.span.end - 1] !== ";")
    )
      throw Error("UNSUPPORTED_GOOSE_SECTION");
    return { text, start };
  });
  return { up: sections[0]!, down: sections[1]! };
}

export function summarizeGooseSection(
  section: ReturnType<typeof parseGooseSections>["up"],
  digest: string,
) {
  const grammar = summarizeGrammar(section.text, section.lexical),
    findings = staticRisks(grammar, digest);
  return {
    status: grammar.status,
    statements: grammar.statements.length,
    critical: findings.filter((f) => f.severity === "critical").length,
    high: findings.filter((f) => f.severity === "high").length,
    unknown: grammar.status !== "partial",
  };
}
