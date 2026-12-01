import { createHash } from "node:crypto";
import { lstat, opendir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { inspectPostgres } from "../../core/src/lexical.js";
import { summarizeGrammar } from "../../core/src/postgres-grammar.js";
import { staticRisks } from "../../core/src/risk-rules.js";
import { summarizeAnalysis } from "../../core/src/analysis-summary.js";
import { declaredPostgres, limits, orderMigrations } from "../../core/src/migrations.js";

import { readBounded } from "./local-file.js";

// CLI caller explicitly selects the local project and a direct child directory.
// No recursive search, symlink traversal, source database, shell or network.
export async function discover(root: string, directory: string, version: string) {
  const engine = declaredPostgres(version);
  if (!/^[a-zA-Z0-9_-]+$/.test(directory)) throw new Error("INVALID_DIRECTORY");
  const selected = resolve(root);
  if (await realpath(selected) !== selected) throw new Error("UNSAFE_ROOT");
  const folder = join(selected, directory);
  const stat = await lstat(folder);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (await realpath(folder)) !== folder) {
    throw new Error("UNSAFE_DIRECTORY");
  }
  const names: string[] = [];
  let entries = 0;
  const dir = await opendir(folder);
  for await (const entry of dir) {
    if (++entries > limits.entries) throw new Error("ENTRY_LIMIT");
    if (!/\.sql$/i.test(entry.name)) continue;
    if (!entry.isFile() || entry.isSymbolicLink()) throw new Error("UNSAFE_FILE");
    names.push(entry.name);
    if (names.length > limits.files) throw new Error("FILE_LIMIT");
  }
  const order = orderMigrations(names);
  let totalBytes = 0;
  let totalStatements=0,totalFindings=0;
  const migrations = [];
  for (const item of order.files) {
    if ((await realpath(folder)) !== folder) throw new Error("SOURCE_CHANGED");
    const path = join(folder, item.name);
    if ((await realpath(path)) !== path) throw new Error("UNSAFE_FILE");
    const buffer = await readBounded(path, limits.bytes - totalBytes);
    totalBytes += buffer.length;
    if ((await realpath(folder)) !== folder) throw new Error("SOURCE_CHANGED");
    const sql = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer);
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    const inspection=inspectPostgres(sql);
    const grammar = summarizeGrammar(sql,inspection);
    const findings=staticRisks(grammar,sha256);
    totalStatements+=grammar.statements.length;totalFindings+=findings.length;
    if(totalStatements>10000||totalFindings>20000)throw new Error("ANALYSIS_LIMIT");
    migrations.push({
      ...item,
      relativePath: directory + "/" + item.name,
      sha256,
      bytes: buffer.length,
      inspection,
      grammar,
      statementBindings:grammar.statements.map((s,index)=>({ordinal:index+1,kind:s.kind,start:s.span.start,end:s.span.end,line:s.line,column:s.column,sha256:createHash("sha256").update(sql.slice(s.span.start,s.span.end),"utf8").digest("hex")})),
      findings,
    });
  }
  return {
    schemaVersion: 1,
    mode: "offline" as const,
    engine,
    totalBytes,
    duplicates: order.duplicates,
    gaps: order.gaps,
    migrations,
    analysis: summarizeAnalysis(migrations),
    limitations: ["PARTIAL_GRAMMAR", "DECLARED_VERSION", "NO_DATABASE_ACCESS", "NO_EXECUTION"],
  };
}
