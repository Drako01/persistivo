import { attachCleanupReview } from "../../adapters/src/cleanup-review-projection.js";
import { analyzeEngineDirectory } from "../../adapters/src/engine-analysis.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import {
  reviewRecoveryWorkspace,
  reviewIndependentWorkspace,
} from "../../adapters/src/workspace-runtime-store.js";
import { workspaceRecoverySummary } from "../../adapters/src/workspace-plan.js";
import { reviewBoundWorkspace } from "../../adapters/src/workspace-runtime-store.js";
import { buildWorkspacePlan } from "../../adapters/src/workspace-plan.js";
import { reviewWorkspaceRun } from "../../adapters/src/workspace-recovery-review.js";
import { workspacePlanSummary } from "../../adapters/src/workspace-plan.js";
import {
  reviewReleaseDossier,
  prepareReleaseDossier,
} from "../../adapters/src/release-dossier.js";
import {
  readinessMarkdown,
  readinessJUnit,
} from "../../core/src/release-readiness.js";
import { qualificationHistory } from "../../adapters/src/qualification-history.js";
import {
  compareStatementRuns,
  statementMarkdown,
  statementJUnit,
} from "../../core/src/statement-evidence.js";
import { readBoundStatementJournal } from "../../adapters/src/statement-binding.js";
import { reviewProjectPolicy } from "../../adapters/src/policy-analysis.js";
import { reviewQualificationSuiteFile } from "../../adapters/src/qualification-suite.js";
import {
  exportExchangeBundle,
  importExchangeBundle,
} from "../../adapters/src/ecosystem-bundle-analysis.js";
import { previewArchiveRemoval } from "../../adapters/src/archive-retention.js";
import { reviewGoose } from "../../adapters/src/goose-analysis.js";
import { nativeStateReview } from "../../adapters/src/native-framework-analysis.js";
import { readStatementJournal } from "../../adapters/src/statement-store.js";
import {
  reviewIndexedProject,
  compareIndexedProjects,
  retentionReview,
  reviewProjectPortfolio,
} from "../../adapters/src/project-index-analysis.js";
import {
  generateNativeManifest,
  nativeVersionReview,
  nativeLedgerReview,
} from "../../adapters/src/native-framework-analysis.js";
import {
  analyzeFramework,
  frameworkLedgerReview,
} from "../../adapters/src/framework-analysis.js";
import {
  buildExchange,
  importExchange,
  compareExchanges,
} from "../../adapters/src/ecosystem-exchange.js";
import {
  analyzeProject,
  catalogSummary,
  ledgerSummary,
  loadProject,
  schemaSummary,
} from "../../adapters/src/metadata-analysis.js";
import {
  evidenceSummary,
  baselineSummary,
} from "../../adapters/src/evidence-analysis.js";
import { captureSummary } from "../../adapters/src/catalog-capture-analysis.js";
import { createOfflinePlan } from "../../adapters/src/rehearsal-analysis.js";
import { journalSummary } from "../../adapters/src/journal-analysis.js";
import { archiveJournal } from "../../adapters/src/journal-archive.js";
import { executionManifest } from "../../adapters/src/execution-manifest.js";
import { readTypedExecutionJournal } from "../../adapters/src/typed-execution-store.js";
import { typedMigrationAnalysis } from "../../adapters/src/typed-migration-analysis.js";
import { independentPlan } from "../../adapters/src/independent-plan.js";
import { readIndependentJournal } from "../../adapters/src/independent-journal-store.js";
import {
  readRuntimeEvidence,
  compareRuntimeRuns,
  runtimeHistory,
} from "../../adapters/src/runtime-evidence-store.js";
import {
  runtimeMarkdown,
  runtimeJUnit,
} from "../../core/src/runtime-evidence.js";
import { readRuntimeJournal } from "../../adapters/src/runtime-journal-store.js";
import { runtimePreflight } from "../../adapters/src/runtime-preflight.js";
import { recoverySummary } from "../../adapters/src/recovery-analysis.js";
import { integritySummary } from "../../adapters/src/integrity-analysis.js";
import { buildOfflineEvidence } from "../../core/src/offline-evidence.js";
import {
  evidenceJUnit,
  evidenceMarkdown,
} from "../../core/src/evidence-formats.js";
export type CliResult = { code: number; stdout: string; stderr: string };
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const success = (stdout: string, code = 3): CliResult => ({
  code,
  stdout,
  stderr: "",
});
const invalid = (): CliResult => ({
  code: 2,
  stdout: "",
  stderr:
    "Usage: persistivo source-profile-preview ROOT DRAFT | source-profile-publish ROOT DRAFT APPROVAL_SHA256 | project-selected ROOT | project-selected-review ROOT CONFIG_SHA256 | demo-preview ROOT ENGINE VERSION safe|regressed | demo-publish ROOT ENGINE VERSION safe|regressed APPROVAL_SHA256 | demo-verify ROOT ENGINE VERSION safe|regressed | m9-source ROOT PROFILE CLIENT | exchange-native-import ROOT FILE noditrivo|contractivo | exchange-orquestivo-intent | exchange-vivativo-attach ENGINE [PORT] | mcp-stdio ROOT [WORKSPACE_SHA256] | mcp-harness-config ROOT [TRUSTED_NODE] | enterprise-review ROOT PORTFOLIO POLICY [json|markdown|junit] | enterprise-policy-prepare ROOT DRAFT | enterprise-policy-preview ROOT DRAFT | enterprise-policy-publish ROOT DRAFT APPROVAL_SHA256 | enterprise-gate ROOT PORTFOLIO POLICY | enterprise-portfolio ROOT SELECTION | enterprise-portfolio-preview ROOT SELECTION | enterprise-portfolio-publish ROOT SELECTION APPROVAL_SHA256 | m9-history ROOT FAMILY [AFTER_RUNID] | m9-journal ROOT FAMILY RUNID [PLAN] | m9-restore-review ROOT FAMILY ORIGIN DESTINATION PLAN | m9-cleanup ROOT PLAN FAMILY RUNID [--approval-stdin] | sqlserver-batches ROOT SQL | sqlserver-framework ROOT MANIFEST LEDGER | mongodb-metadata-compare ROOT BEFORE AFTER | sqlserver-metadata-compare ROOT BEFORE AFTER | sqlserver-fixture-plan ROOT PLAN | sqlserver-rehearse ROOT PLAN IMAGE_DIGEST [--approval-stdin] | mongodb-fixture-plan ROOT PLAN | mongodb-rehearse ROOT PLAN IMAGE_DIGEST [--approval-stdin] | mongodb-rehearse-independent ROOT PLAN IMAGE_DIGEST [--approval-stdin] | sqlserver-rehearse-independent ROOT PLAN IMAGE_DIGEST [--approval-stdin] | framework-discover ROOT FRAMEWORK ENGINE VERSION DIRECTORY | framework-discovery-preview ROOT FRAMEWORK ENGINE VERSION DIRECTORY [LEDGER] | framework-discovery-publish ROOT FRAMEWORK ENGINE VERSION DIRECTORY APPROVAL_SHA256 [LEDGER] | framework-phase-review ROOT SELECTION [LEDGER] | framework-phase-preview ROOT SELECTION | framework-phase-publish ROOT SELECTION APPROVAL_SHA256 | flyway-discover-ledger ROOT ENGINE VERSION DIRECTORY LEDGER | framework-selection ROOT SELECTION | framework-manifest-preview ROOT SELECTION | framework-manifest-publish ROOT SELECTION APPROVAL_SHA256 | liquibase-manifest-preview ROOT CHANGELOG VERSION ENGINE | liquibase-manifest-publish ROOT CHANGELOG VERSION ENGINE APPROVAL_SHA256 | exchange-probato-sarif ROOT MANIFEST --include-source-paths | exchange-vinculivo ROOT MANIFEST | exchange-scoped-export ROOT MANIFEST CONSUMER | exchange-scoped-import ROOT FILE [SHA256] | m5-compare-archive ROOT SELECTION BASELINE_SHA256 | m5-remove-selection-preview ROOT SELECTION json|markdown|junit | m5-remove-selection ROOT SELECTION json|markdown|junit APPROVAL_SHA256 | m5-run-history ROOT all [RUN_PREFIX] | m5-review ROOT SELECTION [json|markdown|junit] | m5-local-policy ROOT POLICY | m5-archive-remove-preview ROOT RUNID | m5-archive-remove ROOT RUNID APPROVAL_SHA256 | m5-export-preview ROOT REPORT markdown|junit | m5-export-store ROOT REPORT markdown|junit APPROVAL_SHA256 | m5-export-remove-preview ROOT RUNID markdown|junit | m5-export-remove ROOT RUNID markdown|junit APPROVAL_SHA256 | m5-migrate ROOT FILE SHA256 | m5-workspace-report ROOT PROJECT DRAFT RUNID bound|independent | m5-static-report ROOT ENGINE VERSION DIRECTORY [json|markdown|junit] | m5-runtime-report ROOT RUNID DRAFT [json|markdown|junit] | m5-history ROOT all [DIGEST_PREFIX] | m5-archive-preview ROOT REPORT | m5-archive-store ROOT REPORT APPROVAL_SHA256 | m5-relational-report ROOT RUNID [json|markdown|junit] | m5-compare ROOT BEFORE AFTER BASELINE_SHA256 | m5-gate ROOT REPORT strict|regression-only [BASELINE BASELINE_SHA256] | engine-capabilities ENGINE VERSION | engine-analyze ROOT ENGINE VERSION DIRECTORY | sqlite-catalog ROOT FILE | sqlite-snapshot ROOT FILE | relational-catalog ROOT FILE | relational-drift ROOT BEFORE AFTER | engine-ledger ROOT ENGINE VERSION DIRECTORY LEDGER | relational-evidence ROOT RUNID [json|markdown|junit] | relational-compare ROOT LEFT_RUN RIGHT_RUN | relational-history ROOT all | relational-gate ROOT RUNID | relational-source ROOT PROFILE CLIENT | relational-cleanup ROOT PLAN RUNID [--approval-stdin] | cleanup-review ROOT RUNID [ATTEMPTID] | engine-project ROOT CONFIG | engine-policy ROOT CONFIG WAIVERS | engine-static-gate ROOT CONFIG [POLICY] | engine-framework ROOT MANIFEST [LEDGER] | engine-framework-gate ROOT MANIFEST | relational-plan ROOT FILE | relational-journal ROOT RUNID | relational-rehearse ROOT FILE [IMAGE_DIGEST] [--approval-stdin] | validate ROOT CONFIG | analyze ROOT CONFIG | report ROOT CONFIG json|markdown|junit | gate ROOT CONFIG | policy-review ROOT CONFIG WAIVERS | catalog ROOT FILE | compare ROOT BEFORE AFTER | ledger ROOT CONFIG FILE | evidence ROOT FILE [SHA256] | baseline ROOT BEFORE AFTER | capture ROOT FILE [SHA256] | plan ROOT CONFIG DRAFT | journal ROOT FILE [SHA256] | journal-archive ROOT FILE | archive-removal-preview ROOT FILE | integrity ROOT FILE [SHA256] | recovery ROOT FILE [SHA256] | runtime-preflight ROOT DRAFT | execution-manifest ROOT CONFIG DRAFT | workspace-rehearse ROOT CONFIG DRAFT [SELECTION] [--approval-stdin] | workspace-rehearse-independent ROOT CONFIG DRAFT [--approval-stdin] | workspace-cleanup ROOT DRAFT RUNID runtime|origin|destination [--approval-stdin] | workspace-plan ROOT CONFIG | workspace-recovery-plan ROOT CONFIG SELECTION | workspace-recovery-review ROOT CONFIG SELECTION RUNID | workspace-independent-review ROOT CONFIG RUNID | workspace-review ROOT CONFIG RUNID | workspace-bound-review ROOT CONFIG RUNID | runtime-journal ROOT RUNID | runtime-evidence ROOT RUNID [json|markdown|junit] | runtime-compare ROOT BEFORE AFTER | runtime-history ROOT all | independent-plan ROOT DRAFT | independent-review ROOT RUNID | typed-migration ROOT FILE | typed-review ROOT RUNID | release-prepare ROOT SELECTION | release-review ROOT DOSSIER [json|markdown|junit] | qualification-history ROOT all | statement-compare ROOT BEFORE AFTER | statement-review ROOT RUNID [json|markdown|junit] | bound-statement-review ROOT RUNID | qualification-suite-review ROOT FILE | framework-analyze ROOT MANIFEST | framework-ledger ROOT MANIFEST LEDGER | exchange-export ROOT MANIFEST CONSUMER | exchange-import ROOT FILE [SHA256] | exchange-compare ROOT BEFORE AFTER | exchange-bundle ROOT MANIFEST TARGETS | exchange-bundle-review ROOT FILE | liquibase-manifest ROOT CHANGELOG VERSION | liquibase-text-manifest ROOT CHANGELOG VERSION [ENGINE] | native-manifest ROOT SELECTION | native-compare ROOT BEFORE AFTER | native-ledger ROOT MANIFEST PROJECTION | native-state ROOT MANIFEST PROJECTION | goose-review ROOT SELECTION | project-portfolio ROOT INDEX | project-review ROOT INDEX ID | project-compare ROOT INDEX BEFORE:AFTER | retention ROOT POLICY\n",
});
export async function dispatch(args: readonly string[]): Promise<CliResult> {
  const [command, root, file, extra, runId] = args;
  if (args.length === 1 && (command === "--help" || command === "-h"))
    return success(invalid().stderr, 0);
  if (
    command === "source-profile-preview" ||
    command === "source-profile-publish"
  ) {
    const publish = command === "source-profile-publish";
    if (
      !root ||
      !file ||
      args.length !== (publish ? 4 : 3) ||
      (publish && !extra)
    )
      return invalid();
    try {
      const m = await import(
        "../../adapters/src/source-profile-publication.js"
      );
      return publish
        ? success(json(await m.publishSourceDraft(root, file, extra)), 0)
        : success(json(await m.previewSourceDraft(root, file)), 3);
    } catch {
      return { code: 4, stdout: "", stderr: "SOURCE_PROFILE_BLOCKED\n" };
    }
  }
  if (command === "project-selected" || command === "project-selected-review") {
    const review = command === "project-selected-review";
    if (!root || args.length !== (review ? 3 : 2) || (review && !file))
      return invalid();
    try {
      if (review) {
        const { reviewSelectedProject } = await import(
          "../../adapters/src/selected-project-review.js"
        );
        return success(json(await reviewSelectedProject(root, file!)), 3);
      }
      const { inspectSelectedProject } = await import(
        "../../adapters/src/selected-project.js"
      );
      const selected = await inspectSelectedProject(root);
      return success(json(selected), selected.status === "configured" ? 3 : 4);
    } catch {
      return { code: 4, stdout: "", stderr: "PROJECT_SELECTION_BLOCKED\n" };
    }
  }
  if (command === "demo-verify") {
    if (!root || !file || !extra || !runId || args.length !== 5)
      return invalid();
    try {
      const { verifySyntheticDemo } = await import(
        "../../adapters/src/synthetic-demo-publication.js"
      );
      return success(
        json(await verifySyntheticDemo(root, file, extra, runId)),
        3,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "DEMO_VERIFY_BLOCKED\n" };
    }
  }
  if (command === "demo-preview" || command === "demo-publish") {
    const publish = command === "demo-publish";
    if (!root || !file || !extra || !runId || args.length !== (publish ? 6 : 5))
      return invalid();
    try {
      const m = await import(
        "../../adapters/src/synthetic-demo-publication.js"
      );
      return publish
        ? success(
            json(
              await m.publishSyntheticDemo(root, file, extra, runId, args[5]),
            ),
            0,
          )
        : success(
            json(await m.previewSyntheticDemo(root, file, extra, runId)),
            3,
          );
    } catch {
      return { code: 4, stdout: "", stderr: "DEMO_BLOCKED\n" };
    }
  }
  if (command === "exchange-orquestivo-intent" && args.length === 1) {
    const { orquestivoIntent } = await import(
      "../../core/src/m6-native-contracts.js"
    );
    return success(json(orquestivoIntent()), 3);
  }
  if (command === "exchange-vivativo-attach") {
    if (
      !root ||
      args.length > 3 ||
      (file !== undefined && !/^\d{1,5}$/.test(file))
    )
      return invalid();
    try {
      const { vivativoAttachManifest } = await import(
        "../../core/src/m6-native-contracts.js"
      );
      return success(
        json(
          vivativoAttachManifest(
            root,
            file === undefined ? null : Number(file),
          ),
        ),
        3,
      );
    } catch {
      return invalid();
    }
  }
  if (command === "exchange-native-import") {
    if (!root || !file || !extra || args.length !== 4) return invalid();
    try {
      const { importNativeConsumerEvidence } = await import(
        "../../adapters/src/m6-native-contracts.js"
      );
      return success(
        json(await importNativeConsumerEvidence(root, file, extra)),
        3,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "NATIVE_CONSUMER_BLOCKED\n" };
    }
  }
  if (command === "mcp-harness-config") {
    if (!root || ![2, 3].includes(args.length)) return invalid();
    try {
      return success(
        json(
          await (
            await import("../../adapters/src/mcp-harness-config.js")
          ).previewHarnessMcpConfig(root, file),
        ),
        3,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "MCP_HARNESS_CONFIG_BLOCKED\n" };
    }
  }
  if (
    command === "enterprise-portfolio-preview" ||
    command === "enterprise-portfolio-publish"
  ) {
    const publish = command === "enterprise-portfolio-publish";
    if (
      !root ||
      !file ||
      args.length !== (publish ? 4 : 3) ||
      (publish && !extra)
    )
      return invalid();
    try {
      const m = await import("../../adapters/src/enterprise-snapshot.js");
      return publish
        ? success(
            json(await m.publishEnterprisePortfolio(root, file, extra)),
            0,
          )
        : success(json(await m.previewEnterprisePortfolio(root, file)), 3);
    } catch {
      return { code: 4, stdout: "", stderr: "ENTERPRISE_PORTFOLIO_BLOCKED\n" };
    }
  }
  if (command === "enterprise-portfolio") {
    if (!root || !file || args.length !== 3) return invalid();
    try {
      return success(
        json(
          await (
            await import("../../adapters/src/enterprise-snapshot.js")
          ).prepareEnterprisePortfolio(root, file),
        ),
        3,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "ENTERPRISE_PORTFOLIO_BLOCKED\n" };
    }
  }
  if (
    command === "enterprise-policy-preview" ||
    command === "enterprise-policy-publish"
  ) {
    const publish = command === "enterprise-policy-publish";
    if (
      !root ||
      !file ||
      args.length !== (publish ? 4 : 3) ||
      (publish && !extra)
    )
      return invalid();
    try {
      const m = await import("../../adapters/src/enterprise-policy.js");
      return publish
        ? success(json(await m.publishOrganizationPolicy(root, file, extra)), 0)
        : success(
            json(await m.previewOrganizationPolicyPublication(root, file)),
            3,
          );
    } catch {
      return { code: 4, stdout: "", stderr: "ENTERPRISE_POLICY_BLOCKED\n" };
    }
  }
  if (command === "enterprise-policy-prepare") {
    if (!root || !file || args.length !== 3) return invalid();
    try {
      const { previewOrganizationPolicy } = await import(
        "../../adapters/src/enterprise-policy.js"
      );
      return success(json(await previewOrganizationPolicy(root, file)), 0);
    } catch {
      return { code: 4, stdout: "", stderr: "ENTERPRISE_POLICY_BLOCKED\n" };
    }
  }
  if (command === "enterprise-gate") {
    if (!root || !file || !extra || args.length !== 4) return invalid();
    try {
      const { enterpriseReview, enterpriseGate } = await import(
        "../../adapters/src/enterprise-review.js"
      );
      const gate = enterpriseGate(await enterpriseReview(root, file, extra));
      return success(json(gate), gate.verdict === "BLOCKED" ? 1 : 3);
    } catch {
      return { code: 4, stdout: "", stderr: "ENTERPRISE_GATE_BLOCKED\n" };
    }
  }
  if (command === "enterprise-review") {
    if (
      !root ||
      !file ||
      !extra ||
      args.length < 4 ||
      args.length > 5 ||
      !["json", "markdown", "junit"].includes(args[4] ?? "json")
    )
      return invalid();
    try {
      const { enterpriseReview, enterpriseMarkdown, enterpriseJUnit } =
        await import("../../adapters/src/enterprise-review.js");
      const report = await enterpriseReview(root, file, extra);
      return success(
        args[4] === "markdown"
          ? enterpriseMarkdown(report)
          : args[4] === "junit"
            ? enterpriseJUnit(report)
            : json(report),
        report.verdict === "BLOCKED" ? 4 : 3,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "ENTERPRISE_REVIEW_BLOCKED\n" };
    }
  }
  if (command === "m9-history") {
    if (
      !root ||
      !file ||
      args.length < 3 ||
      args.length > 4 ||
      !["mongodb", "sqlserver"].includes(file)
    )
      return invalid();
    try {
      const { reviewM9History } = await import(
        "../../adapters/src/m9-history.js"
      );
      return success(json(await reviewM9History(root, file, extra)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "M9_HISTORY_BLOCKED\n" };
    }
  }
  if (command === "m9-restore-review") {
    if (!root || !file || !extra || !runId || !args[5] || args.length !== 6)
      return invalid();
    try {
      const { reviewM9RestorePair } = await import(
        "../../adapters/src/m9-journal.js"
      );
      const result = await reviewM9RestorePair(
        root,
        file,
        extra,
        runId,
        args[5],
      );
      return success(json(result), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "M9_RESTORE_REVIEW_BLOCKED\n" };
    }
  }
  if (command === "m9-journal") {
    if (
      !root ||
      !file ||
      !extra ||
      (args.length !== 4 && args.length !== 5) ||
      !["mongodb", "sqlserver"].includes(file)
    )
      return invalid();
    try {
      const { reviewM9JournalWithRecovery } = await import(
        "../../adapters/src/m9-journal-review.js"
      );
      return success(
        json(await reviewM9JournalWithRecovery(root, file, extra, runId)),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "M9_JOURNAL_BLOCKED\n" };
    }
  }
  if (command === "sqlserver-fixture-plan") {
    if (!root || !file || args.length !== 3) return invalid();
    try {
      const { inspectSqlServerFixturePlan } = await import(
        "../../adapters/src/m9-sqlserver-plan.js"
      );
      return success(json(await inspectSqlServerFixturePlan(root, file)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "M9_SQLSERVER_PLAN_BLOCKED\n" };
    }
  }
  if (command === "mongodb-fixture-plan") {
    if (!root || !file || args.length !== 3) return invalid();
    try {
      const { inspectMongoFixturePlan } = await import(
        "../../adapters/src/m9-mongo-plan.js"
      );
      return success(json(await inspectMongoFixturePlan(root, file)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "M9_MONGO_PLAN_BLOCKED\n" };
    }
  }
  if (command === "sqlserver-metadata-compare") {
    if (!root || !file || !extra || args.length !== 4)
      return { code: 2, stdout: "", stderr: "INVALID_ARGUMENTS\n" };
    try {
      return success(
        json(
          await (
            await import("../../adapters/src/m9-static.js")
          ).reviewSqlServerCatalogs(root, file, extra),
        ),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "M9_STATIC_REVIEW_BLOCKED\n" };
    }
  }
  if (
    command === "sqlserver-batches" ||
    command === "mongodb-metadata-compare"
  ) {
    if (
      !root ||
      !file ||
      (command === "sqlserver-batches"
        ? args.length !== 3
        : args.length !== 4 || !extra)
    )
      return invalid();
    try {
      const { reviewSqlServerBatches, reviewMongoMetadata } = await import(
        "../../adapters/src/m9-static.js"
      );
      return success(
        json(
          command === "sqlserver-batches"
            ? await reviewSqlServerBatches(root, file)
            : await reviewMongoMetadata(root, file, extra!),
        ),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "M9_STATIC_REVIEW_BLOCKED\n" };
    }
  }
  if (command === "exchange-probato-sarif") {
    if (
      !root ||
      !file ||
      args.length !== 4 ||
      extra !== "--include-source-paths"
    )
      return invalid();
    try {
      const { exportProbatoSarif } = await import(
        "../../adapters/src/m6-probato.js"
      );
      return success(json(await exportProbatoSarif(root, file)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "EXCHANGE_BLOCKED\n" };
    }
  }
  if (command === "exchange-vinculivo") {
    if (!root || !file || args.length !== 3) return invalid();
    try {
      const { exportVinculivoEvidence } = await import(
        "../../adapters/src/m6-exchange.js"
      );
      return success(json(await exportVinculivoEvidence(root, file)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "EXCHANGE_BLOCKED\n" };
    }
  }
  if (command === "liquibase-text-manifest") {
    if (![4, 5].includes(args.length) || !root || !file || !extra)
      return invalid();
    try {
      const { liquibaseTextManifest } = await import(
        "../../adapters/src/liquibase-text.js"
      );
      return success(
        json(
          await liquibaseTextManifest(root, file, extra, runId ?? "postgresql"),
        ),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "LIQUIBASE_TEXT_BLOCKED\n" };
    }
  }
  if (command === "flyway-discover-ledger") {
    if (args.length !== 6 || !root || !file || !extra || !runId || !args[5])
      return invalid();
    try {
      const { discoverFlywayWithLedger } = await import(
        "../../adapters/src/framework-discovery.js"
      );
      return success(
        json(await discoverFlywayWithLedger(root, file, extra, runId, args[5])),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "FLYWAY_HISTORY_BLOCKED\n" };
    }
  }
  if (command === "sqlserver-framework") {
    if (args.length !== 4 || !root || !file || !extra) return invalid();
    try {
      const { reviewSqlServerFramework } = await import(
        "../../adapters/src/sqlserver-framework-ledger.js"
      );
      return success(
        json(await reviewSqlServerFramework(root, file, extra)),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "TSQL_FRAMEWORK_BLOCKED\n" };
    }
  }
  if (
    command === "framework-phase-preview" ||
    command === "framework-phase-publish"
  ) {
    const publish = command === "framework-phase-publish";
    if (
      !root ||
      !file ||
      args.length !== (publish ? 4 : 3) ||
      (publish && !extra)
    )
      return invalid();
    try {
      const { previewFrameworkPhaseSelection, publishFrameworkPhaseSelection } =
        await import("../../adapters/src/framework-phase-review.js");
      return success(
        json(
          publish
            ? await publishFrameworkPhaseSelection(root, file, extra!)
            : await previewFrameworkPhaseSelection(root, file),
        ),
        publish ? 0 : 4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "FRAMEWORK_PHASE_BLOCKED\n" };
    }
  }
  if (command === "framework-phase-review") {
    if (!root || !file || args.length < 3 || args.length > 4) return invalid();
    try {
      const { reviewFrameworkPhases } = await import(
        "../../adapters/src/framework-phase-review.js"
      );
      return success(json(await reviewFrameworkPhases(root, file, extra)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "FRAMEWORK_PHASE_BLOCKED\n" };
    }
  }
  if (
    command === "framework-discovery-preview" ||
    command === "framework-discovery-publish"
  ) {
    const publish = command === "framework-discovery-publish";
    const directory = args[5],
      approval = publish ? args[6] : undefined;
    const ledger = args[publish ? 7 : 6];
    if (
      !root ||
      !file ||
      !extra ||
      !runId ||
      !directory ||
      (publish && !approval) ||
      args.length < (publish ? 7 : 6) ||
      args.length > (publish ? 8 : 7)
    )
      return invalid();
    const input = {
      framework: file,
      engine: extra,
      version: runId,
      directory,
      ...(ledger ? { ledger } : {}),
    };
    try {
      const { previewNativeDiscovery, publishNativeDiscovery } = await import(
        "../../adapters/src/framework-discovery.js"
      );
      return publish
        ? success(json(await publishNativeDiscovery(root, input, approval!)), 0)
        : success(json(await previewNativeDiscovery(root, input)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "FRAMEWORK_DISCOVERY_BLOCKED\n" };
    }
  }
  if (command === "framework-discover") {
    if (args.length !== 6 || !root || !file || !extra || !runId || !args[5])
      return invalid();
    try {
      const { discoverFramework } = await import(
        "../../adapters/src/framework-discovery.js"
      );
      return success(
        json(await discoverFramework(root, file, extra, runId, args[5])),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "FRAMEWORK_DISCOVERY_BLOCKED\n" };
    }
  }
  if (
    command === "framework-manifest-preview" ||
    command === "framework-manifest-publish" ||
    command === "liquibase-manifest-preview" ||
    command === "liquibase-manifest-publish"
  ) {
    const liquibase = command.startsWith("liquibase"),
      publish = command.endsWith("-publish");
    if (
      !root ||
      !file ||
      args.length !== (liquibase ? 5 : 3) + Number(publish) ||
      (liquibase && (!extra || !runId))
    )
      return invalid();
    const selection = liquibase
      ? { kind: "liquibase" as const, file, version: extra!, engine: runId! }
      : { kind: "sql-export" as const, file };
    try {
      const { previewFrameworkManifest, publishFrameworkManifest } =
        await import("../../adapters/src/framework-manifest-publication.js");
      return publish
        ? success(
            json(await publishFrameworkManifest(root, selection, args.at(-1)!)),
            0,
          )
        : success(json(await previewFrameworkManifest(root, selection)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "FRAMEWORK_MANIFEST_BLOCKED\n" };
    }
  }
  if (command === "framework-selection") {
    if (!root || !file || args.length !== 3) return invalid();
    try {
      const { previewFrameworkSelection } = await import(
        "../../adapters/src/m6-framework-selection.js"
      );
      return success(
        json((await previewFrameworkSelection(root, file)).manifest),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "FRAMEWORK_SELECTION_BLOCKED\n" };
    }
  }
  if (
    command === "exchange-scoped-export" ||
    command === "exchange-scoped-import"
  ) {
    if (
      !root ||
      !file ||
      (command === "exchange-scoped-export"
        ? args.length !== 4 || !extra
        : args.length < 3 ||
          args.length > 4 ||
          (extra !== undefined && !/^[a-f0-9]{64}$/.test(extra)))
    )
      return invalid();
    try {
      const { exportScopedExchange, importScopedExchange } = await import(
        "../../adapters/src/m6-exchange.js"
      );
      return success(
        json(
          command === "exchange-scoped-export"
            ? await exportScopedExchange(root, file, extra!)
            : await importScopedExchange(root, file, extra),
        ),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "EXCHANGE_BLOCKED\n" };
    }
  }
  if (command === "m5-compare-archive") {
    if (!root || !file || !extra || args.length !== 4) return invalid();
    try {
      const { compareM5ArchivedBaseline } = await import(
        "../../adapters/src/m5-baseline.js"
      );
      return success(
        json(await compareM5ArchivedBaseline(root, file, extra)),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "M5_BASELINE_BLOCKED\n" };
    }
  }
  if (
    command === "m5-remove-selection-preview" ||
    command === "m5-remove-selection"
  ) {
    if (
      !root ||
      !file ||
      (extra !== "json" && extra !== "markdown" && extra !== "junit") ||
      args.length !== (command === "m5-remove-selection" ? 5 : 4)
    )
      return invalid();
    try {
      const a = await import("../../adapters/src/m5-history.js"),
        e = await import("../../adapters/src/m5-export.js");
      const preview = command === "m5-remove-selection-preview";
      if (extra === "json")
        return success(
          json(
            preview
              ? await a.previewM5ArchiveRemoval(root, file, true)
              : await a.removeM5Archive(root, file, runId!, () => true, true),
          ),
          4,
        );
      return success(
        json(
          preview
            ? await e.previewM5ExportRemoval(root, file, extra, true)
            : await e.removeM5Export(
                root,
                file,
                extra,
                runId!,
                () => true,
                true,
              ),
        ),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "M5_REMOVAL_BLOCKED\n" };
    }
  }
  if (command === "m5-run-history") {
    if (!root || file !== "all" || args.length < 3 || args.length > 4)
      return invalid();
    try {
      const { m5RunHistory } = await import(
        "../../adapters/src/m5-run-history.js"
      );
      return success(json(await m5RunHistory(root, extra)), 4);
    } catch {
      return { code: 4, stdout: "", stderr: "M5_HISTORY_BLOCKED\n" };
    }
  }
  if (command === "m5-review") {
    if (!root || !file || args.length < 3 || args.length > 4) return invalid();
    const format = extra ?? "json";
    if (format !== "json" && format !== "markdown" && format !== "junit")
      return invalid();
    try {
      const { readM5Selection } = await import(
        "../../adapters/src/m5-selection.js"
      );
      const { formatM5Report } = await import("../../core/src/m5-evidence.js");
      return success(
        formatM5Report(await readM5Selection(root, file), format),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "M5_REVIEW_BLOCKED\n" };
    }
  }
  if (
    command === "m5-local-policy" ||
    command === "m5-archive-remove-preview" ||
    command === "m5-archive-remove"
  ) {
    if (!root || !file) return invalid();
    try {
      if (command === "m5-local-policy" && args.length === 3) {
        const { reviewM5Policy } = await import(
          "../../adapters/src/m5-policy-review.js"
        );
        const result = await reviewM5Policy(root, file);
        return success(json(result), result.exitCode);
      }
      const { previewM5ArchiveRemoval, removeM5Archive } = await import(
        "../../adapters/src/m5-history.js"
      );
      if (command === "m5-archive-remove-preview" && args.length === 3)
        return success(json(await previewM5ArchiveRemoval(root, file)), 4);
      if (command === "m5-archive-remove" && args.length === 4 && extra)
        return success(json(await removeM5Archive(root, file, extra)), 4);
      return invalid();
    } catch {
      return { code: 4, stdout: "", stderr: "M5_POLICY_OR_ARCHIVE_BLOCKED\n" };
    }
  }
  if (
    command === "m5-history" ||
    command === "m5-archive-preview" ||
    command === "m5-archive-store"
  ) {
    if (!root || !file) return invalid();
    try {
      const history = await import("../../adapters/src/m5-history.js");
      if (
        command === "m5-history" &&
        file === "all" &&
        (args.length === 3 || (args.length === 4 && extra))
      )
        return success(json(await history.m5History(root, extra)), 4);
      const { readM5Report } = await import(
        "../../adapters/src/m5-evidence-review.js"
      );
      if (command === "m5-archive-preview" && args.length === 3)
        return success(
          json(
            await history.previewM5Archive(
              root,
              await readM5Report(root, file),
            ),
          ),
          4,
        );
      if (command === "m5-archive-store" && args.length === 4 && extra)
        return success(
          json(
            await history.storeM5Archive(
              root,
              await readM5Report(root, file),
              extra,
            ),
          ),
          4,
        );
      return invalid();
    } catch {
      return { code: 4, stdout: "", stderr: "M5_ARCHIVE_BLOCKED\n" };
    }
  }
  if (
    [
      "m5-export-preview",
      "m5-export-store",
      "m5-export-remove-preview",
      "m5-export-remove",
    ].includes(command ?? "")
  ) {
    if (!root || !file || (extra !== "markdown" && extra !== "junit"))
      return invalid();
    try {
      const e = await import("../../adapters/src/m5-export.js");
      const { readM5Report } = await import(
        "../../adapters/src/m5-evidence-review.js"
      );
      if (command === "m5-export-preview" && args.length === 4)
        return success(
          json(
            await e.previewM5Export(
              root,
              await readM5Report(root, file),
              extra,
            ),
          ),
          4,
        );
      if (command === "m5-export-store" && args.length === 5 && runId)
        return success(
          json(
            await e.storeM5Export(
              root,
              await readM5Report(root, file),
              extra,
              runId,
            ),
          ),
          4,
        );
      if (command === "m5-export-remove-preview" && args.length === 4)
        return success(
          json(await e.previewM5ExportRemoval(root, file, extra)),
          4,
        );
      if (command === "m5-export-remove" && args.length === 5 && runId)
        return success(
          json(await e.removeM5Export(root, file, extra, runId)),
          4,
        );
      return invalid();
    } catch {
      return { code: 4, stdout: "", stderr: "M5_EXPORT_BLOCKED\n" };
    }
  }
  if (command === "m5-migrate" || command === "m5-workspace-report") {
    if (!root || !file || !extra) return invalid();
    try {
      if (command === "m5-migrate" && args.length === 4) {
        const { migrateM5OfflineReport } = await import(
          "../../adapters/src/m5-evidence-review.js"
        );
        return success(
          json(await migrateM5OfflineReport(root, file, extra)),
          4,
        );
      }
      if (
        command === "m5-workspace-report" &&
        args.length === 6 &&
        runId &&
        (args[5] === "bound" || args[5] === "independent")
      ) {
        const { reviewM5Workspace } = await import(
          "../../adapters/src/m5-workspace-evidence.js"
        );
        return success(
          json(
            await reviewM5Workspace(
              root,
              file,
              extra,
              runId,
              args[5] === "independent",
            ),
          ),
          4,
        );
      }
      return invalid();
    } catch {
      return { code: 4, stdout: "", stderr: "M5_EVIDENCE_BLOCKED\n" };
    }
  }
  if (command === "m5-runtime-report" || command === "m5-static-report") {
    if (!root || !file || !extra) return invalid();
    try {
      const adapter = await import("../../adapters/src/m5-evidence-review.js");
      const { formatM5Report } = await import("../../core/src/m5-evidence.js");
      const format =
        command === "m5-runtime-report"
          ? (args[4] ?? "json")
          : (args[5] ?? "json");
      if (format !== "json" && format !== "markdown" && format !== "junit")
        return invalid();
      if (
        command === "m5-runtime-report" &&
        (args.length === 4 || args.length === 5)
      )
        return success(
          formatM5Report(
            await adapter.reviewM5RuntimeRun(root, file, extra),
            format,
          ),
          4,
        );
      if (
        command === "m5-static-report" &&
        runId &&
        (args.length === 5 || args.length === 6)
      )
        return success(
          formatM5Report(
            await adapter.reviewM5StaticProject(root, file, extra, runId),
            format,
          ),
          3,
        );
      return invalid();
    } catch {
      return { code: 4, stdout: "", stderr: "M5_EVIDENCE_BLOCKED\n" };
    }
  }
  if (
    command === "m5-relational-report" ||
    command === "m5-compare" ||
    command === "m5-gate"
  ) {
    if (!root || !file) return invalid();
    try {
      const adapter = await import("../../adapters/src/m5-evidence-review.js");
      const core = await import("../../core/src/m5-evidence.js");
      if (
        command === "m5-relational-report" &&
        (args.length === 3 ||
          (args.length === 4 &&
            (extra === "json" || extra === "markdown" || extra === "junit")))
      )
        return success(
          core.formatM5Report(
            await adapter.reviewM5RelationalRun(root, file),
            (extra ?? "json") as "json" | "markdown" | "junit",
          ),
          4,
        );
      if (command === "m5-compare" && args.length === 5 && extra && runId)
        return success(
          json(
            core.compareM5Reports(
              await adapter.readM5Report(root, file),
              await adapter.readM5Report(root, extra),
              runId,
            ),
          ),
          4,
        );
      if (
        command === "m5-gate" &&
        ((extra === "strict" && args.length === 4) ||
          (extra === "regression-only" &&
            args.length === 6 &&
            runId &&
            args[5]))
      ) {
        const result = core.evaluateM5Gate(
          await adapter.readM5Report(root, file),
          extra,
          runId ? await adapter.readM5Report(root, runId) : undefined,
          args[5],
        );
        return success(json(result), result.exitCode);
      }
      return invalid();
    } catch {
      return { code: 4, stdout: "", stderr: "M5_EVIDENCE_BLOCKED\n" };
    }
  }
  if (command === "cleanup-review") {
    if (!root || !file || args.length < 3 || args.length > 4) return invalid();
    try {
      const { reviewCleanupAttempt, reviewCleanupAttempts } = await import(
        "../../adapters/src/cleanup-attempt.js"
      );
      return success(
        json(
          extra
            ? await reviewCleanupAttempt(root, file, extra)
            : await reviewCleanupAttempts(root, file),
        ),
        3,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "CLEANUP_REVIEW_BLOCKED\n" };
    }
  }
  if (command === "engine-framework-gate") {
    if (!root || !file || args.length !== 3) return invalid();
    try {
      const { analyzeEngineFramework } = await import(
        "../../adapters/src/engine-framework.js"
      );
      const result = await analyzeEngineFramework(root, file);
      const gate = result.staticGate;
      if (!gate) throw Error("STATIC_REVIEW_REQUIRED");
      return success(json(gate), gate.verdict === "FAIL" ? 1 : 3);
    } catch {
      return { code: 4, stdout: "", stderr: "ENGINE_OPERATION_BLOCKED\n" };
    }
  }
  if (command === "engine-static-gate") {
    if (!root || !file || args.length > 4) return invalid();
    try {
      const { analyzeEngineProject } = await import(
        "../../adapters/src/engine-project.js"
      );
      const result = await analyzeEngineProject(root, file, extra);
      const gate = result.staticGate;
      return success(
        json(gate),
        gate.verdict === "PASS" ? 0 : gate.verdict === "FAIL" ? 1 : 3,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "ENGINE_OPERATION_BLOCKED\n" };
    }
  }
  if (
    command === "engine-project" ||
    command === "engine-policy" ||
    command === "engine-framework"
  ) {
    if (
      !root ||
      !file ||
      args.length > 4 ||
      (command === "engine-project" && args.length !== 3) ||
      (command === "engine-policy" && !extra)
    )
      return invalid();
    try {
      if (command === "engine-framework") {
        const { analyzeEngineFramework } = await import(
          "../../adapters/src/engine-framework.js"
        );
        return success(
          json(await analyzeEngineFramework(root, file, extra)),
          3,
        );
      }
      const { analyzeEngineProject } = await import(
        "../../adapters/src/engine-project.js"
      );
      return success(json(await analyzeEngineProject(root, file, extra)), 3);
    } catch {
      return { code: 4, stdout: "", stderr: "ENGINE_OPERATION_BLOCKED\n" };
    }
  }
  if (
    command === "relational-catalog" ||
    command === "relational-drift" ||
    command === "sqlite-snapshot" ||
    command === "engine-ledger" ||
    command === "relational-evidence" ||
    command === "relational-history" ||
    command === "relational-compare" ||
    command === "relational-gate"
  ) {
    try {
      if (command === "engine-ledger") {
        if (args.length !== 6 || !root || !file || !extra || !runId || !args[5])
          return invalid();
        const { reviewEngineLedger } = await import(
          "../../adapters/src/relational-ledger.js"
        );
        return success(
          json(await reviewEngineLedger(root, file, extra, runId, args[5])),
          3,
        );
      }
      if (!root || !file) return invalid();
      if (command === "sqlite-snapshot" && args.length === 3) {
        const { captureLocalSqliteCatalog } = await import(
          "../../adapters/src/relational-catalog-service.js"
        );
        return success(json(await captureLocalSqliteCatalog(root, file)), 3);
      }
      if (
        (command === "relational-catalog" && args.length === 3) ||
        (command === "relational-drift" && args.length === 4 && extra)
      ) {
        const { reviewCatalogFiles } = await import(
          "../../adapters/src/relational-catalog-service.js"
        );
        return success(json(await reviewCatalogFiles(root, file, extra)), 3);
      }
      const e = await import("../../adapters/src/relational-evidence.js");
      if (command === "relational-compare" && args.length === 4 && extra)
        return success(
          json(await e.compareRelationalEvidence(root, file, extra)),
          4,
        );
      if (
        command === "relational-history" &&
        args.length === 3 &&
        file === "all"
      )
        return success(json(await e.relationalHistory(root)), 4);
      if (command === "relational-gate" && args.length === 3)
        return success(json(await e.relationalGate(root, file)), 4);
      if (
        command === "relational-evidence" &&
        (args.length === 3 ||
          (args.length === 4 && ["json", "markdown", "junit"].includes(extra!)))
      )
        return success(
          e.formatRelationalEvidence(
            await e.readRelationalEvidence(root, file),
            (extra ?? "json") as "json" | "markdown" | "junit",
          ),
          4,
        );
      return invalid();
    } catch {
      return { code: 4, stdout: "", stderr: "RELATIONAL_OPERATION_BLOCKED\n" };
    }
  }
  if (command === "relational-plan" || command === "relational-journal") {
    if (args.length !== 3 || !root || !file) return invalid();
    try {
      if (command === "relational-plan") {
        const { inspectRelationalPlan } = await import(
          "../../adapters/src/relational-service.js"
        );
        return success(json(await inspectRelationalPlan(root, file)), 4);
      }
      const { reviewRelationalJournal } = await import(
        "../../adapters/src/relational-journal.js"
      );
      return success(
        json(
          await attachCleanupReview(
            root,
            await reviewRelationalJournal(root, file),
          ),
        ),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "RELATIONAL_OPERATION_BLOCKED\n" };
    }
  }
  if (
    command === "engine-capabilities" ||
    command === "engine-analyze" ||
    command === "sqlite-catalog"
  ) {
    try {
      if (
        command === "engine-capabilities" &&
        args.length === 3 &&
        root &&
        file
      ) {
        const { describeProductEngine } = await import(
          "../../core/src/product-engine-registry.js"
        );
        return success(json(describeProductEngine(root, file)), 3);
      }
      if (
        command === "engine-analyze" &&
        args.length === 5 &&
        root &&
        file &&
        extra &&
        runId
      )
        return success(
          json(await analyzeEngineDirectory(root, file, extra, runId)),
          3,
        );
      if (command === "sqlite-catalog" && args.length === 3 && root && file) {
        const { inspectSqliteSource, summarizeSqliteCatalog } = await import(
          "../../adapters/src/sqlite-catalog.js"
        );
        return success(
          json(summarizeSqliteCatalog(inspectSqliteSource(root, file))),
          3,
        );
      }
      return invalid();
    } catch {
      return { code: 4, stdout: "", stderr: "ENGINE_OPERATION_BLOCKED\n" };
    }
  }
  if (command === "workspace-recovery-review") {
    if (args.length !== 5 || !root || !file || !extra || !runId)
      return invalid();
    try {
      return success(
        json(await reviewRecoveryWorkspace(root, file, extra, runId)),
        4,
      );
    } catch {
      return { code: 4, stdout: "", stderr: "OFFLINE_OPERATION_BLOCKED\n" };
    }
  }
  if (!command || !root || !file || args.length > 4) return invalid();
  if (
    ![
      "validate",
      "analyze",
      "report",
      "gate",
      "policy-review",
      "catalog",
      "compare",
      "ledger",
      "evidence",
      "baseline",
      "capture",
      "plan",
      "journal",
      "journal-archive",
      "archive-removal-preview",
      "integrity",
      "recovery",
      "runtime-preflight",
      "execution-manifest",
      "workspace-plan",
      "workspace-recovery-plan",
      "workspace-independent-review",
      "workspace-review",
      "workspace-bound-review",
      "runtime-journal",
      "runtime-evidence",
      "runtime-compare",
      "runtime-history",
      "independent-plan",
      "independent-review",
      "typed-migration",
      "typed-review",
      "release-prepare",
      "release-review",
      "qualification-history",
      "statement-compare",
      "statement-review",
      "bound-statement-review",
      "qualification-suite-review",
      "framework-analyze",
      "framework-ledger",
      "exchange-export",
      "exchange-import",
      "exchange-compare",
      "exchange-bundle",
      "exchange-bundle-review",
      "liquibase-manifest",
      "native-manifest",
      "native-compare",
      "native-ledger",
      "native-state",
      "goose-review",
      "project-portfolio",
      "project-review",
      "project-compare",
      "retention",
    ].includes(command)
  )
    return invalid();
  if (
    command === "evidence" ||
    command === "capture" ||
    command === "journal" ||
    command === "integrity" ||
    command === "recovery" ||
    command === "exchange-import"
  ) {
    if (args.length !== 3 && args.length !== 4) return invalid();
    if (extra !== undefined && !/^[a-f0-9]{64}$/.test(extra)) return invalid();
  } else if (
    command === "runtime-evidence" ||
    command === "release-review" ||
    command === "statement-review"
  ) {
    if (extra !== undefined && !["json", "markdown", "junit"].includes(extra))
      return invalid();
  } else if (
    [
      "workspace-recovery-plan",
      "workspace-independent-review",
      "workspace-review",
      "workspace-bound-review",
      "liquibase-manifest",
      "project-review",
      "project-compare",
      "native-compare",
      "native-ledger",
      "native-state",
      "framework-ledger",
      "exchange-export",
      "exchange-compare",
      "exchange-bundle",
      "runtime-compare",
      "statement-compare",
      "compare",
      "ledger",
      "report",
      "policy-review",
      "baseline",
      "plan",
      "execution-manifest",
    ].includes(command)
      ? !extra || args.length !== 4
      : args.length !== 3
  )
    return invalid();
  if (
    (command === "runtime-history" || command === "qualification-history") &&
    file !== "all"
  )
    return invalid();
  if (command === "report" && !["json", "markdown", "junit"].includes(extra!))
    return invalid();
  try {
    if (command === "validate") {
      const p = await loadProject(root, file);
      return success(
        json({
          kind: "config-validation",
          configSha256: p.configSha256,
          mode: p.config.mode,
          version: p.config.version,
          valid: true,
          release: "INCONCLUSIVE",
        }),
        0,
      );
    }
    if (command === "policy-review")
      return success(json(await reviewProjectPolicy(root, file, extra!)), 4);
    if (command === "evidence")
      return success(json(await evidenceSummary(root, file, extra)));
    if (command === "baseline")
      return success(json(await baselineSummary(root, file, extra!)));
    if (command === "workspace-independent-review")
      return success(
        json(await reviewIndependentWorkspace(root, file, extra!)),
        4,
      );
    if (command === "workspace-bound-review")
      return success(
        json(
          await reviewBoundWorkspace(
            root,
            await buildWorkspacePlan(root, file),
            extra!,
          ),
        ),
        4,
      );
    if (command === "workspace-review")
      return success(json(await reviewWorkspaceRun(root, file, extra!)), 4);
    if (command === "workspace-recovery-plan")
      return success(
        json(await workspaceRecoverySummary(root, file, extra!)),
        4,
      );
    if (command === "workspace-plan")
      return success(json(await workspacePlanSummary(root, file)), 4);
    if (command === "execution-manifest")
      return success(json(await executionManifest(root, file, extra!)), 4);
    if (command === "runtime-evidence") {
      const e = await readRuntimeEvidence(root, file);
      return success(
        extra === "markdown"
          ? runtimeMarkdown(e)
          : extra === "junit"
            ? runtimeJUnit(e)
            : json(e),
        4,
      );
    }
    if (command === "runtime-compare")
      return success(json(await compareRuntimeRuns(root, file, extra!)), 4);
    if (command === "project-portfolio")
      return success(json(await reviewProjectPortfolio(root, file)), 4);
    if (command === "project-review")
      return success(json(await reviewIndexedProject(root, file, extra!)), 4);
    if (command === "project-compare")
      return success(json(await compareIndexedProjects(root, file, extra!)), 4);
    if (command === "retention")
      return success(json(await retentionReview(root, file)), 4);
    if (command === "liquibase-manifest")
      return success(json(await generateNativeManifest(root, file, extra!)), 4);
    if (command === "native-manifest")
      return success(json(await generateNativeManifest(root, file)), 4);
    if (command === "native-compare")
      return success(json(await nativeVersionReview(root, file, extra!)), 4);
    if (command === "goose-review")
      return success(json(await reviewGoose(root, file)), 4);
    if (command === "native-state")
      return success(json(await nativeStateReview(root, file, extra!)), 4);
    if (command === "native-ledger")
      return success(json(await nativeLedgerReview(root, file, extra!)), 4);
    if (command === "framework-analyze")
      return success(json(await analyzeFramework(root, file)), 4);
    if (command === "framework-ledger")
      return success(json(await frameworkLedgerReview(root, file, extra!)), 4);
    if (command === "exchange-bundle")
      return success(
        json((await exportExchangeBundle(root, file, extra!)).bundle),
        4,
      );
    if (command === "exchange-bundle-review")
      return success(json(await importExchangeBundle(root, file)), 4);
    if (command === "exchange-export")
      return success(
        json((await buildExchange(root, file, extra!)).evidence),
        4,
      );
    if (command === "exchange-import")
      return success(json(await importExchange(root, file, extra)), 4);
    if (command === "exchange-compare")
      return success(json(await compareExchanges(root, file, extra!)), 4);
    if (command === "qualification-suite-review")
      return success(json(await reviewQualificationSuiteFile(root, file)), 4);
    if (command === "bound-statement-review")
      return success(json(await readBoundStatementJournal(root, file)), 4);
    if (command === "release-prepare")
      return success(json(await prepareReleaseDossier(root, file)), 4);
    if (command === "release-review") {
      const r = await reviewReleaseDossier(root, file);
      return success(
        extra === "markdown"
          ? readinessMarkdown(r)
          : extra === "junit"
            ? readinessJUnit(r)
            : json(r),
        4,
      );
    }
    if (command === "qualification-history")
      return success(json(await qualificationHistory(root)), 4);
    if (command === "statement-compare")
      return success(
        json(
          compareStatementRuns(
            await readStatementJournal(root, file),
            await readStatementJournal(root, extra!),
          ),
        ),
        4,
      );
    if (command === "statement-review") {
      const r = await readStatementJournal(root, file);
      return success(
        extra === "markdown"
          ? statementMarkdown(r)
          : extra === "junit"
            ? statementJUnit(r)
            : json(r),
        4,
      );
    }
    if (command === "typed-review")
      return success(json(await readTypedExecutionJournal(root, file)), 4);
    if (command === "typed-migration")
      return success(json(await typedMigrationAnalysis(root, file)), 4);
    if (command === "independent-plan")
      return success(json(await independentPlan(root, file)), 4);
    if (command === "independent-review")
      return success(
        json(
          await attachCleanupReview(
            root,
            await readIndependentJournal(root, file),
          ),
        ),
        4,
      );
    if (command === "runtime-history")
      return success(json(await runtimeHistory(root)), 4);
    if (command === "runtime-journal")
      return success(
        json(
          await attachCleanupReview(root, await readRuntimeJournal(root, file)),
        ),
        4,
      );
    if (command === "runtime-preflight")
      return success(json(await runtimePreflight(root, file)), 4);
    if (command === "recovery")
      return success(json(await recoverySummary(root, file, extra)));
    if (command === "integrity")
      return success(json(await integritySummary(root, file, extra)));
    if (command === "journal")
      return success(json(await journalSummary(root, file, extra)), 4);
    if (command === "archive-removal-preview")
      return success(json(await previewArchiveRemoval(root, file)), 4);
    if (command === "journal-archive")
      return success(json(await archiveJournal(root, file)), 4);
    if (command === "plan")
      return success(json(await createOfflinePlan(root, file, extra!)), 4);
    if (command === "capture")
      return success(json(await captureSummary(root, file, extra)));
    if (command === "catalog")
      return success(json(await catalogSummary(root, file)));
    if (command === "compare")
      return success(json(await schemaSummary(root, file, extra!)));
    if (command === "ledger")
      return success(json(await ledgerSummary(root, file, extra!)));
    const { report } = await analyzeProject(root, file);
    const evidence = buildOfflineEvidence(report);
    if (command === "report" && extra === "markdown")
      return success(evidenceMarkdown(evidence));
    if (command === "report" && extra === "junit")
      return success(evidenceJUnit(evidence));
    if (command === "gate")
      return success(
        json({
          kind: "release-gate",
          verdict: "INCONCLUSIVE",
          reason: "RUNTIME_EVIDENCE_REQUIRED",
          summary: evidence.summary,
        }),
      );
    return success(json(evidence));
  } catch {
    // Do not expose paths, user input, filesystem messages or SQL.
    return { code: 4, stdout: "", stderr: "OFFLINE_OPERATION_BLOCKED\n" };
  }
}
