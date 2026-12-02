import { boundedInteger, sha256 } from "./rehearsal-contract.js";
import { migrationSafety, safetySummary } from "./migration-safety.js";
import { limits } from "./migrations.js";
import type { StatementKind } from "./postgres-grammar.js";
export type StatementBinding = {
  ordinal: number;
  kind: StatementKind;
  start: number;
  end: number;
  line: number;
  column: number;
  sha256: string;
};
export type ManifestSource = {
  ordinal: number;
  sha256: string;
  bytes: number;
  grammar: {
    status: string;
    statements: readonly {
      kind: StatementKind;
      span: { start: number; end: number };
      line: number;
      column: number;
    }[];
  };
  statementBindings: readonly StatementBinding[];
};
export function bindExecutionManifest(input: {
  planSha256: string;
  configSha256: string;
  projectSha256: string;
  sources: readonly ManifestSource[];
  blockers: readonly string[];
}) {
  if (input.sources.length > limits.files)
    throw new Error("MANIFEST_FILE_LIMIT");
  let totalBytes = 0,
    totalStatements = 0,
    unknown = 0;
  const sources = input.sources.map((s, index) => {
    const bytes = boundedInteger(s.bytes, 0, limits.bytes);
    totalBytes += bytes;
    if (
      totalBytes > limits.bytes ||
      s.grammar.statements.length !== s.statementBindings.length
    )
      throw new Error("MANIFEST_SOURCE_MISMATCH");
    if (!["partial", "unsupported", "malformed"].includes(s.grammar.status))
      throw new Error("MANIFEST_SOURCE_STATUS");
    if (s.grammar.status !== "partial") unknown++;
    let previousEnd = 0;
    const statements = s.statementBindings.map((b, i) => {
      const g = s.grammar.statements[i]!;
      if (
        b.ordinal !== i + 1 ||
        b.kind !== g.kind ||
        b.start !== g.span.start ||
        b.end !== g.span.end ||
        b.line !== g.line ||
        b.column !== g.column
      )
        throw new Error("MANIFEST_STATEMENT_MISMATCH");
      const start = boundedInteger(b.start, previousEnd, bytes),
        end = boundedInteger(b.end, start + 1, bytes);
      previousEnd = end;
      if (++totalStatements > 10000)
        throw new Error("MANIFEST_STATEMENT_LIMIT");
      return {
        ordinal: i + 1,
        kind: g.kind,
        start,
        end,
        line: boundedInteger(g.line, 1, bytes + 1),
        column: boundedInteger(g.column, 1, bytes + 1),
        sha256: sha256(b.sha256),
        safety: migrationSafety(g.kind),
      };
    });
    return {
      sourceId: index + 1,
      ordinal: boundedInteger(s.ordinal, 0, 999999999999),
      sha256: sha256(s.sha256),
      bytes,
      status: s.grammar.status,
      statements,
    };
  });
  // This is an offline binding, never a capability or an executable SQL program.
  return {
    schemaVersion: 1 as const,
    kind: "offline-execution-manifest" as const,
    planSha256: sha256(input.planSha256),
    configSha256: sha256(input.configSha256),
    projectSha256: sha256(input.projectSha256),
    sources,
    safety: safetySummary(sources),
    totalBytes,
    totalStatements,
    unknown,
    blockerCount: input.blockers.length,
    verdict: "BLOCKED" as const,
    executable: false as const,
    executionStatus: "NOT_RUN" as const,
  };
}
