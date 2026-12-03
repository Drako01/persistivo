import { findingTargets, type FindingTarget } from "./finding-targets.js";
import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import {
  parseFrameworkManifest,
  parseFrameworkLedger,
  sqlPath,
} from "../../core/src/framework-manifest.js";
import { inspectFrameworkDependencies } from "../../core/src/framework-dependencies.js";
import { combineFrameworkDependencies } from "../../core/src/framework-dependency-review.js";
import {
  reviewRelationalDependencies,
  type DependencyRef,
} from "../../core/src/relational-risk.js";
import { collectSqlDependencies } from "./sql-dependencies.js";
import { compareFrameworkLedger } from "../../core/src/framework-ledger.js";
import { inspectPostgres } from "../../core/src/lexical.js";
import { summarizeGrammar } from "../../core/src/postgres-grammar.js";
import { staticRisks } from "../../core/src/risk-rules.js";
import { summarizeAnalysis } from "../../core/src/analysis-summary.js";
import { migrationSafety } from "../../core/src/migration-safety.js";
import { limits } from "../../core/src/migrations.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
export async function checkedPath(root: string, path: string) {
  const parts = sqlPath(path).split("/");
  let current = root;
  for (const [i, p] of parts.entries()) {
    current = join(current, p);
    const s = await lstat(current);
    if (
      s.isSymbolicLink() ||
      (await realpath(current)) !== current ||
      (i === parts.length - 1 ? !s.isFile() : !s.isDirectory())
    )
      throw Error("UNSAFE_FRAMEWORK_PATH");
  }
  return current;
}
// Revalidate all bound inputs immediately before returning a static review.
export async function verifyFrameworkInputs(
  guard: Awaited<ReturnType<typeof rootGuard>>,
  file: string,
  digest: string,
  entries: readonly { path: string; sha256: string }[],
) {
  await guard.verify();
  for (const entry of entries) {
    await guard.verify();
    const path = await checkedPath(guard.selected, entry.path);
    if (hash(await readBounded(path, limits.bytes)) !== entry.sha256)
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if (
    hash((await readLocalJson(guard.selected, file, 262144)).bytes) !== digest
  )
    throw Error("FRAMEWORK_MANIFEST_CHANGED");
  await guard.verify();
}

export async function analyzeFramework(
  root: string,
  file: string,
  onSources?: (targets: readonly (FindingTarget | null)[]) => void,
) {
  const { selected, verify } = await rootGuard(root),
    raw = await readLocalJson(selected, file, 262144),
    manifest = parseFrameworkManifest(raw.value);
  const dependencies = inspectFrameworkDependencies(manifest.entries),
    migrations = [];
  const refs: DependencyRef[] = [];
  let totalBytes = 0,
    statements = 0,
    findings = 0;
  for (const [i, e] of manifest.entries.entries()) {
    await verify();
    const path = await checkedPath(selected, e.path),
      bytes = await readBounded(path, limits.bytes - totalBytes);
    await checkedPath(selected, e.path);
    await verify();
    const digest = hash(bytes);
    if (digest !== e.sha256) throw Error("FRAMEWORK_SOURCE_CHANGED");
    totalBytes += bytes.length;
    const sql = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    const grammar = summarizeGrammar(sql, inspectPostgres(sql)),
      risks = staticRisks(grammar, digest);
    statements += grammar.statements.length;
    findings += risks.length;
    if (statements > 10000 || findings > 20000)
      throw Error("FRAMEWORK_ANALYSIS_LIMIT");
    collectSqlDependencies(refs, "postgresql", sql, i + 1, grammar);
    migrations.push({
      ordinal: i + 1,
      sha256: digest,
      bytes: bytes.length,
      grammar,
      findings: risks,
    });
  }
  // Re-read exact manifest and each source before emitting review; not a runtime capability.
  const current = await readLocalJson(selected, file, 262144);
  if (hash(current.bytes) !== hash(raw.bytes))
    throw Error("FRAMEWORK_MANIFEST_CHANGED");
  for (const e of manifest.entries) {
    await verify();
    const p = await checkedPath(selected, e.path);
    if (hash(await readBounded(p, limits.bytes)) !== e.sha256)
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  await verify();
  const sqlDependencies = reviewRelationalDependencies(
    refs,
    migrations.map((m) => m.ordinal),
    migrations
      .filter(
        (m) =>
          m.grammar.status !== "partial" ||
          !m.grammar.statements.length ||
          m.grammar.statements.some((statement) =>
            statement.features?.includes("dependency-scope-unknown"),
          ),
      )
      .map((m) => m.ordinal),
  );
  const dependencyAssessment = combineFrameworkDependencies(
    dependencies,
    sqlDependencies,
  );
  onSources?.(
    findingTargets({
      dependencyAssessment,
      migrations: migrations.map((m, i) => ({
        ...m,
        relativePath: manifest.entries[i]!.path,
      })),
    }),
  );
  const analysis = summarizeAnalysis(migrations);
  const report = {
    kind: "framework-analysis" as const,
    framework: manifest.framework,
    version: manifest.engine.version,
    inputSha256: hash(raw.bytes),
    totalBytes,
    dependencies,
    dependencyAssessment,
    analysis,
    files: migrations.map((m) => ({
      ordinal: m.ordinal,
      sha256: m.sha256,
      bytes: m.bytes,
      status: m.grammar.status,
      statements: m.grammar.statements.map((s) => ({
        kind: s.kind,
        line: s.line,
        column: s.column,
        safety: migrationSafety(s.kind).category,
      })),
      findings: m.findings.map((f) => ({
        id: f.id,
        severity: f.severity,
        rationale: f.rationale,
        ruleVersion: f.ruleVersion,
        confidence: f.confidence,
        scope: f.scope,
        span: f.span,
        line: f.line,
        column: f.column,
      })),
    })),
    provenance: "explicit-export-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
  return { ...report, reportSha256: hash(JSON.stringify(report)) };
}
export async function frameworkLedgerReview(
  root: string,
  file: string,
  ledgerFile: string,
) {
  const guard = await rootGuard(root),
    first = await readLocalJson(guard.selected, file, 262144),
    report = await analyzeFramework(guard.selected, file),
    manifest = parseFrameworkManifest(first.value);
  if (report.inputSha256 !== hash(first.bytes))
    throw Error("FRAMEWORK_MANIFEST_CHANGED");
  const raw = await readLocalJson(guard.selected, ledgerFile, 262144),
    ledger = parseFrameworkLedger(raw.value);
  const review = compareFrameworkLedger(manifest, ledger);
  await verifyFrameworkInputs(
    guard,
    file,
    report.inputSha256,
    manifest.entries,
  );
  if (
    !(await readLocalJson(guard.selected, ledgerFile, 262144)).bytes.equals(
      raw.bytes,
    )
  )
    throw Error("FRAMEWORK_LEDGER_CHANGED");
  await guard.verify();
  return {
    ...review,
    inputSha256: report.inputSha256,
    reportSha256: report.reportSha256,
    ledgerSha256: hash(raw.bytes),
  };
}
export async function frameworkSummary(root: string, file: string) {
  const r = await analyzeFramework(root, file);
  return {
    reportSha256: r.reportSha256,
    inputSha256: r.inputSha256,
    files: r.files.length,
    totalBytes: r.totalBytes,
    statements: r.analysis.statements,
    unknownFiles: r.analysis.unknownFiles,
    critical: r.analysis.severity.critical,
    high: r.analysis.severity.high,
    dependencies: r.dependencies.edges.length,
    blocked: r.dependencies.blocked.length,
    cycles: r.dependencies.cycles.length,
    missing: r.dependencies.missing.length,
    executable: false as const,
  };
}
