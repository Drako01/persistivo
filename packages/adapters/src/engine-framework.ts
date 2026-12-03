import { findingTargets, type FindingTarget } from "./finding-targets.js";
import { createHash } from "node:crypto";
import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import {
  frameworks,
  frameworkPath,
  frameworkId,
  sqlPath,
  parseFrameworkLedger,
  type Framework,
  type FrameworkEntry,
} from "../../core/src/framework-manifest.js";
import { compareFrameworkLedger } from "../../core/src/framework-ledger.js";
import {
  nativeVersion,
  normalizeNativeLedger,
} from "../../core/src/native-framework.js";
import { normalizeLiquibaseLedger } from "../../core/src/liquibase-ledger.js";
import { reviewNativeState } from "../../core/src/native-ledger-state.js";
import { gooseVersion } from "../../core/src/goose-native.js";
import { inspectFrameworkDependencies } from "../../core/src/framework-dependencies.js";
import { combineFrameworkDependencies } from "../../core/src/framework-dependency-review.js";
import {
  reviewRelationalDependencies,
  type DependencyRef,
} from "../../core/src/relational-risk.js";
import { collectSqlDependencies } from "./sql-dependencies.js";
import { relationalRisks } from "../../core/src/relational-risk.js";
import { summarizeGrammar } from "../../core/src/postgres-grammar.js";
import { staticRisks } from "../../core/src/risk-rules.js";
import { limits } from "../../core/src/migrations.js";
import { readLocalJson, readBounded } from "./local-file.js";
import { checkedPath, verifyFrameworkInputs } from "./framework-analysis.js";
import { rootGuard } from "./runtime-journal-store.js";
const hash = (v: Buffer) => createHash("sha256").update(v).digest("hex");
export function parseEngineFramework(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "framework",
    "engine",
    "version",
    "entries",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "framework-sql-export" ||
    typeof r.framework !== "string" ||
    !frameworks.includes(r.framework as Framework) ||
    typeof r.engine !== "string" ||
    typeof r.version !== "string" ||
    !Array.isArray(r.entries) ||
    !r.entries.length ||
    r.entries.length > limits.files
  )
    throw Error("ENGINE_FRAMEWORK_MANIFEST");
  const framework = r.framework as Framework,
    profile = resolveEngine(r.engine).describe(r.version);
  const entries: FrameworkEntry[] = r.entries.map((raw) => {
    const e = exactRecord(raw, ["id", "path", "sha256", "dependsOn"]),
      id = frameworkId(e.id),
      path = sqlPath(e.path);
    if (
      !frameworkPath(framework, path) ||
      !Array.isArray(e.dependsOn) ||
      e.dependsOn.length > limits.files
    )
      throw Error("ENGINE_FRAMEWORK_ENTRY");
    const dependsOn = e.dependsOn.map(frameworkId);
    if (new Set(dependsOn).size !== dependsOn.length)
      throw Error("ENGINE_FRAMEWORK_ENTRY");
    return { id, path, sha256: sha256(e.sha256), dependsOn };
  });
  if (
    new Set(entries.map((e) => e.id.toLowerCase())).size !== entries.length ||
    new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length
  )
    throw Error("ENGINE_FRAMEWORK_DUPLICATE");
  return { framework, profile, entries };
}
export function reviewEngineFrameworkLedger(
  manifest: ReturnType<typeof parseEngineFramework>,
  input: unknown,
) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("FRAMEWORK_LEDGER_BINDING");
  const kind = (input as Record<string, unknown>).kind;
  if (kind === "framework-ledger-export")
    return compareFrameworkLedger(manifest, parseFrameworkLedger(input));
  const framework = manifest.framework;
  if (
    framework === "flyway" ||
    framework === "prisma" ||
    framework === "go-migrate"
  ) {
    for (const entry of manifest.entries)
      if (entry.id !== nativeVersion(framework, entry.path))
        throw Error("FRAMEWORK_NATIVE_IDENTITY");
  }
  if (framework === "goose")
    for (const entry of manifest.entries)
      if (entry.id !== gooseVersion(entry.path))
        throw Error("FRAMEWORK_NATIVE_IDENTITY");
  if (kind === "native-state-projection")
    return reviewNativeState(manifest, input);
  if (kind !== "native-ledger-projection")
    throw Error("FRAMEWORK_LEDGER_BINDING");
  return compareFrameworkLedger(
    manifest,
    framework === "liquibase"
      ? normalizeLiquibaseLedger(input)
      : normalizeNativeLedger(input, manifest),
  );
}

export async function analyzeEngineFramework(
  root: string,
  file: string,
  ledgerFile?: string,
  onSources?: (targets: readonly (FindingTarget | null)[]) => void,
) {
  const guard = await rootGuard(root),
    raw = await readLocalJson(guard.selected, file, 262144),
    manifest = parseEngineFramework(raw.value),
    adapter = resolveEngine(manifest.profile.family);
  const dependencies = inspectFrameworkDependencies(manifest.entries),
    files = [];
  const refs: DependencyRef[] = [];
  let bytes = 0,
    statements = 0,
    findings = 0;
  for (const [i, e] of manifest.entries.entries()) {
    await guard.verify();
    const p = await checkedPath(guard.selected, e.path),
      content = await readBounded(p, limits.bytes - bytes);
    if (hash(content) !== e.sha256) throw Error("FRAMEWORK_SOURCE_CHANGED");
    const sql = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(content),
      inspection = adapter.inspect(sql);
    const risks =
      adapter.family === "postgresql"
        ? staticRisks(summarizeGrammar(sql), e.sha256)
        : relationalRisks(inspection, e.sha256);
    bytes += content.length;
    statements += inspection.statements.length;
    findings += risks.length;
    if (statements > 10000 || findings > 20000)
      throw Error("FRAMEWORK_ANALYSIS_LIMIT");
    collectSqlDependencies(refs, adapter.family, sql, i + 1, inspection);
    files.push({
      ordinal: i + 1,
      sha256: e.sha256,
      bytes: content.length,
      inspection,
      findings: risks,
    });
  }
  let ledger = null;
  if (ledgerFile !== undefined) {
    const input = await readLocalJson(guard.selected, ledgerFile, 262144),
      r = exactRecord(input.value, [
        "schemaVersion",
        "engine",
        "version",
        "ledger",
      ]);
    if (
      r.schemaVersion !== 1 ||
      r.engine !== manifest.profile.family ||
      r.version !== manifest.profile.version
    )
      throw Error("FRAMEWORK_LEDGER_BINDING");
    ledger = {
      ...reviewEngineFrameworkLedger(manifest, r.ledger),
      ledgerSha256: hash(input.bytes),
    };
  }
  await verifyFrameworkInputs(guard, file, hash(raw.bytes), manifest.entries);
  if (
    ledgerFile !== undefined &&
    ledger &&
    hash((await readLocalJson(guard.selected, ledgerFile, 262144)).bytes) !==
      ledger.ledgerSha256
  )
    throw Error("FRAMEWORK_LEDGER_CHANGED");
  await guard.verify();
  const sqlDependencies = reviewRelationalDependencies(
    refs,
    files.map((m) => m.ordinal),
    files
      .filter(
        (m) =>
          m.inspection.status !== "partial" ||
          !m.inspection.statements.length ||
          m.inspection.statements.some((statement) =>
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
      files: files.map((f, i) => ({
        ...f,
        relativePath: manifest.entries[i]!.path,
      })),
    }),
  );
  return {
    schemaVersion: 1,
    kind: "engine-framework-analysis",
    framework: manifest.framework,
    profile: manifest.profile,
    inputSha256: hash(raw.bytes),
    bytes,
    statements,
    findings,
    dependencies,
    dependencyAssessment,
    files,
    ledger,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
