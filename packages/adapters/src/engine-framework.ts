import {
  appendStaticReviewSources,
  parseStaticReviewSelection,
  readStaticReviewEvidence,
  verifyStaticReviewFiles,
} from "./static-review-evidence.js";
import { reviewStaticPolicy } from "./static-review-policy.js";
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
import {
  riskAlternatives,
  riskGuidance,
} from "../../core/src/risk-guidance.js";
import { limits } from "../../core/src/migrations.js";
import { readLocalJson, readBounded } from "./local-file.js";
import { checkedPath, verifyFrameworkInputs } from "./framework-analysis.js";
import { rootGuard } from "./runtime-journal-store.js";
import { localPath } from "./local-path.js";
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
  manifest: Pick<
    ReturnType<typeof parseEngineFramework>,
    "framework" | "entries"
  >,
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
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, file, 262144),
    v2 =
      !!raw.value &&
      typeof raw.value === "object" &&
      (raw.value as { schemaVersion?: unknown }).schemaVersion === 2,
    config = v2
      ? exactRecord(raw.value, [
          "schemaVersion",
          "kind",
          "framework",
          "engine",
          "version",
          "entries",
          "evidence",
          "policy",
        ])
      : null,
    manifest = parseEngineFramework(
      config
        ? {
            schemaVersion: 1,
            kind: config.kind,
            framework: config.framework,
            engine: config.engine,
            version: config.version,
            entries: config.entries,
          }
        : raw.value,
    ),
    selection = config ? parseStaticReviewSelection(config.evidence) : null,
    adapter = resolveEngine(manifest.profile.family);
  if (selection && ledgerFile !== undefined)
    throw Error("FRAMEWORK_LEDGER_BINDING");
  const waiver = config?.policy;
  if (
    config &&
    waiver !== null &&
    (typeof waiver !== "string" || !/^[A-Za-z0-9_-]{1,80}\.json$/.test(waiver))
  )
    throw Error("ENGINE_POLICY_BINDING");
  if (selection)
    verifyStaticReviewFiles(
      file,
      selection,
      typeof waiver === "string" ? waiver : undefined,
    );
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
    if (
      manifest.framework === "goose" &&
      /--\s*\+goose\s+(?:Up|Down|StatementBegin|StatementEnd|NO TRANSACTION)\b/i.test(
        sql,
      )
    )
      throw Error("GOOSE_NATIVE_PHASES_REQUIRE_SEPARATE_REVIEW");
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
      reviewChecks: [...new Set(risks.flatMap((f) => riskGuidance(f.id)))],
      reviewAlternatives: [
        ...new Set(risks.flatMap((f) => riskAlternatives(f.id))),
      ],
    });
  }
  const readLedger = (input: unknown) => {
    const r = exactRecord(input, [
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
    return reviewEngineFrameworkLedger(manifest, r.ledger);
  };
  const integrated = selection
    ? await readStaticReviewEvidence(
        guard,
        { engine: manifest.profile.family, version: manifest.profile.version },
        selection,
        (input) => {
          const report = readLedger(input);
          const ledgerCounts: Record<string, number> = {};
          if (report.kind === "framework-ledger-review") {
            Object.assign(ledgerCounts, report.counts);
            ledgerCounts.RANK_GAPS = report.rankGaps.length;
          } else if (report.framework === "go-migrate") {
            ledgerCounts.DIRTY = Number(report.dirty);
            ledgerCounts.UNINITIALIZED = Number(report.uninitialized);
            ledgerCounts.UNKNOWN_CURRENT = Number(
              !report.matchedCurrent && !report.uninitialized,
            );
          } else if (report.framework === "alembic") {
            ledgerCounts.UNKNOWN_HEADS = report.unknownHeads;
            ledgerCounts.MULTIPLE_HEADS = Number(
              report.matchedHeads.length + report.unknownHeads > 1,
            );
            ledgerCounts.NO_HEADS = Number(
              report.matchedHeads.length + report.unknownHeads === 0,
            );
            ledgerCounts.HEAD_ALIGNMENT = Number(
              report.headAlignment !== "aligned",
            );
            ledgerCounts.REDUNDANT_HEADS = report.redundantHeads.length;
            ledgerCounts.HEAD_GRAPH_UNKNOWN = Number(!report.graphComplete);
          } else {
            ledgerCounts.UNKNOWN_VERSIONS = report.unknownVersions;
            ledgerCounts.REVERTED = report.revertedOrdinals.length;
            ledgerCounts.NOT_LISTED = report.unlistedOrdinals.length;
            ledgerCounts.RANK_GAPS = report.rankGaps.length;
            ledgerCounts.BASELINE_NOT_OBSERVED = Number(
              !report.baselineObserved,
            );
          }
          return {
            report,
            ledgerDetails: report,
            ledgerCounts,
            ledgerIssues: Object.values(ledgerCounts).reduce(
              (a, b) => a + b,
              0,
            ),
          };
        },
      )
    : null;
  let ledger = integrated
    ? {
        ...integrated.ledgerReview.report,
        ledgerSha256: integrated.evidence.ledgerSha256,
      }
    : null;
  if (ledgerFile !== undefined) {
    const input = await readLocalJson(guard.selected, ledgerFile, 262144);
    ledger = { ...readLedger(input.value), ledgerSha256: hash(input.bytes) };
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
  const policyReview = integrated
    ? await reviewStaticPolicy(
        guard,
        manifest.profile,
        hash(raw.bytes),
        files.map((f, i) => ({
          ...f,
          relativePath: manifest.entries[i]!.path,
        })),
        manifest.profile.versionStatus !== "candidate" ||
          dependencyAssessment.order === null,
        typeof waiver === "string" ? waiver : undefined,
        hash(
          Buffer.from(
            JSON.stringify([
              file,
              manifest.framework,
              manifest.profile.family,
              manifest.profile.version,
              selection,
            ]),
          ),
        ),
        true,
      )
    : null;
  await integrated?.verify();
  await policyReview?.verifyPolicy();
  await verifyFrameworkInputs(guard, file, hash(raw.bytes), manifest.entries);
  await guard.verify();
  const sources = appendStaticReviewSources(
    findingTargets({
      dependencyAssessment,
      files: files.map((f, i) => ({
        ...f,
        relativePath: manifest.entries[i]!.path,
      })),
    }),
    integrated?.snapshots ?? [],
  );
  onSources?.(sources.targets);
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
    ...(integrated && policyReview
      ? {
          policy: policyReview.policy,
          staticGate: {
            ...policyReview.staticGate,
            dependencies: dependencyAssessment,
            integrated: {
              ...integrated.evidence,
              driftSources: sources.driftSources,
            },
            policyVerdict: policyReview.staticGate.verdict,
            verdict:
              policyReview.staticGate.verdict === "FAIL"
                ? "FAIL"
                : "INCONCLUSIVE",
          },
        }
      : {}),
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
