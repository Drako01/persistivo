import { attachCleanupReview } from "../../adapters/src/cleanup-review-projection.js";
import { reviewProjectPolicy } from "../../adapters/src/policy-analysis.js";
import { readBoundStatementJournal } from "../../adapters/src/statement-binding.js";
import { compareStatementRuns } from "../../core/src/statement-evidence.js";
import { qualificationHistory } from "../../adapters/src/qualification-history.js";
import { reviewQualificationSuiteFile } from "../../adapters/src/qualification-suite.js";
import {
  prepareReleaseDossier,
  reviewReleaseDossier,
} from "../../adapters/src/release-dossier.js";
import { reviewProjectPortfolio } from "../../adapters/src/project-index-analysis.js";
import { readStatementJournal } from "../../adapters/src/statement-store.js";
import { reviewGoose } from "../../adapters/src/goose-analysis.js";
import { nativeStateReview } from "../../adapters/src/native-framework-analysis.js";
import { previewArchiveRemoval } from "../../adapters/src/archive-retention.js";
import { importExchangeBundle } from "../../adapters/src/ecosystem-bundle-analysis.js";
import {
  generateNativeManifest,
  nativeLedgerReview,
} from "../../adapters/src/native-framework-analysis.js";
import {
  reviewIndexedProject,
  retentionReview,
} from "../../adapters/src/project-index-analysis.js";
import {
  frameworkSummary,
  frameworkLedgerReview,
} from "../../adapters/src/framework-analysis.js";
import { exchangeSummary } from "../../adapters/src/ecosystem-exchange.js";
import { discover } from "../../adapters/src/discovery.js";
import {
  analyzeProject,
  catalogSummary,
  ledgerSummary,
  schemaSummary,
} from "../../adapters/src/metadata-analysis.js";
import {
  evidenceSummary,
  baselineSummary,
} from "../../adapters/src/evidence-analysis.js";
import { captureSummary } from "../../adapters/src/catalog-capture-analysis.js";
import { planSummary } from "../../adapters/src/rehearsal-analysis.js";
import { journalSummary } from "../../adapters/src/journal-analysis.js";
import { executionManifestSummary } from "../../adapters/src/execution-manifest.js";
import { readTypedExecutionJournal } from "../../adapters/src/typed-execution-store.js";
import { typedMigrationSummary } from "../../adapters/src/typed-migration-analysis.js";
import { independentPlan } from "../../adapters/src/independent-plan.js";
import { readIndependentJournal } from "../../adapters/src/independent-journal-store.js";
import {
  readRuntimeEvidence,
  runtimeHistory,
  compareRuntimeRuns,
} from "../../adapters/src/runtime-evidence-store.js";
import { readRuntimeJournal } from "../../adapters/src/runtime-journal-store.js";
import { runtimePreflight } from "../../adapters/src/runtime-preflight.js";
import { recoverySummary } from "../../adapters/src/recovery-analysis.js";
import { integritySummary } from "../../adapters/src/integrity-analysis.js";
import type { State } from "../../ui/src/panel.js";
import {
  isPostgresAction,
  isRelationalAction,
  type OperationAction,
} from "../../ui/src/actions.js";
export type Request =
  | { action: "analyze"; directory: string; version: string }
  | { action: "configured"; config: string }
  | { action: "catalog"; file: string }
  | { action: "compare"; before: string; after: string }
  | { action: "ledger"; config: string; file: string }
  | { action: "evidence"; file: string }
  | { action: "baseline"; before: string; after: string }
  | { action: "capture"; file: string }
  | { action: "plan"; config: string; draft: string }
  | { action: "journal"; file: string }
  | { action: "integrity"; file: string }
  | { action: "recovery"; file: string }
  | { action: "runtimePreflight"; file: string }
  | { action: "executionManifest"; config: string; draft: string }
  | { action: "runtimeJournal"; runId: string }
  | { action: "runtimeEvidence"; runId: string }
  | { action: "runtimeHistory" }
  | { action: "runtimeCompare"; before: string; after: string }
  | { action: "independentPlan"; file: string }
  | { action: "independentReview"; runId: string }
  | { action: "typedMigration"; file: string }
  | { action: "typedReview"; runId: string }
  | { action: "frameworkAnalyze"; file: string }
  | { action: "frameworkLedger"; file: string; ledger: string }
  | { action: "exchangeReview"; file: string }
  | { action: "nativeManifest"; file: string }
  | { action: "nativeLedger"; file: string; ledger: string }
  | { action: "projectReview"; file: string; id: string }
  | { action: "retentionReview"; file: string }
  | { action: "statementReview"; runId: string }
  | { action: "gooseReview"; file: string }
  | { action: "nativeState"; file: string; ledger: string }
  | { action: "archiveRemoval"; file: string }
  | { action: "bundleReview"; file: string }
  | { action: "policyReview"; config: string; file: string }
  | { action: "boundStatementReview"; runId: string }
  | { action: "statementCompare"; before: string; after: string }
  | { action: "qualificationHistory" }
  | { action: "suiteReview"; file: string }
  | { action: "releasePrepare"; file: string }
  | { action: "releaseReview"; file: string }
  | { action: "projectPortfolio"; file: string };
export type PromptKey =
  | "directory"
  | "version"
  | "configFile"
  | "catalogFile"
  | "beforeFile"
  | "afterFile"
  | "ledgerFile"
  | "evidenceFile"
  | "baselineFile"
  | "currentFile"
  | "captureFile"
  | "planFile"
  | "journalFile"
  | "integrityFile"
  | "recoveryFile"
  | "runtimeRunId"
  | "runtimeBeforeId"
  | "runtimeAfterId"
  | "typedMigrationFile"
  | "frameworkFile"
  | "frameworkLedgerFile"
  | "exchangeFile"
  | "nativeSelectionFile"
  | "projectIndexFile"
  | "projectId"
  | "retentionFile"
  | "gooseFile"
  | "nativeStateFile"
  | "bundleFile"
  | "waiverFile"
  | "suiteFile"
  | "releaseSelectionFile"
  | "releaseDossierFile";
// VS Code returns Thenable, not necessarily a native Promise.
export type Ask = (
  key: PromptKey,
  initial: string,
) => PromiseLike<string | undefined>;
export async function collectRequest(
  action: OperationAction,
  ask: Ask,
  valid: () => boolean,
): Promise<Request | undefined> {
  if (isPostgresAction(action) || isRelationalAction(action)) return;
  const read = async (key: PromptKey, initial: string) => {
    if (!valid()) return;
    const value = await ask(key, initial);
    return valid() && value?.trim() ? value : undefined;
  };
  if (action === "analyze") {
    const directory = await read("directory", "migrations");
    if (!directory) return;
    const version = await read("version", "16");
    if (!version) return;
    return { action, directory, version };
  }
  if (action === "nativeManifest" || action === "retentionReview") {
    const file = await read(
      action === "nativeManifest" ? "nativeSelectionFile" : "retentionFile",
      action === "nativeManifest" ? "native-selection.json" : "retention.json",
    );
    if (!file) return;
    return { action, file };
  }
  if (action === "policyReview") {
    const config = await read("configFile", "persistivo.json");
    if (!config) return;
    const file = await read("waiverFile", "risk-waivers.json");
    if (!file) return;
    return { action, config, file };
  }
  if (
    action === "suiteReview" ||
    action === "releasePrepare" ||
    action === "releaseReview" ||
    action === "projectPortfolio"
  ) {
    const file = await read(
      action === "suiteReview"
        ? "suiteFile"
        : action === "releasePrepare"
          ? "releaseSelectionFile"
          : action === "releaseReview"
            ? "releaseDossierFile"
            : "projectIndexFile",
      action === "suiteReview"
        ? "suite.json"
        : action === "releasePrepare"
          ? "release-selection.json"
          : action === "releaseReview"
            ? "release-dossier.json"
            : "project-index.json",
    );
    if (!file) return;
    return { action, file };
  }
  if (action === "projectReview") {
    const file = await read("projectIndexFile", "project-index.json");
    if (!file) return;
    const id = await read("projectId", "");
    if (!id) return;
    return { action, file, id };
  }
  if (
    action === "gooseReview" ||
    action === "archiveRemoval" ||
    action === "bundleReview"
  ) {
    const file = await read(
      action === "gooseReview"
        ? "gooseFile"
        : action === "archiveRemoval"
          ? "journalFile"
          : "bundleFile",
      action === "gooseReview"
        ? "goose-native-selection.json"
        : action === "archiveRemoval"
          ? "run-journal.json"
          : "bundle.json",
    );
    if (!file) return;
    return { action, file };
  }
  if (action === "nativeState") {
    const file = await read("frameworkFile", "framework-go-migrate.json");
    if (!file) return;
    const ledger = await read("nativeStateFile", "native-state.json");
    if (!ledger) return;
    return { action, file, ledger };
  }
  if (action === "nativeLedger") {
    const file = await read("frameworkFile", "framework-flyway.json");
    if (!file) return;
    const ledger = await read("frameworkLedgerFile", "native-ledger.json");
    if (!ledger) return;
    return { action, file, ledger };
  }
  if (action === "frameworkAnalyze" || action === "frameworkLedger") {
    const file = await read("frameworkFile", "framework-flyway.json");
    if (!file) return;
    if (action === "frameworkAnalyze") return { action, file };
    const ledger = await read("frameworkLedgerFile", "framework-ledger.json");
    if (!ledger) return;
    return { action, file, ledger };
  }
  if (action === "exchangeReview") {
    const file = await read("exchangeFile", "exchange.json");
    if (!file) return;
    return { action, file };
  }
  if (
    action === "typedReview" ||
    action === "statementReview" ||
    action === "boundStatementReview"
  ) {
    const runId = await read("runtimeRunId", "");
    if (!runId) return;
    return { action, runId };
  }
  if (action === "typedMigration") {
    const file = await read("typedMigrationFile", "typed-migration.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "independentPlan") {
    const file = await read("planFile", "rehearsal-draft.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "independentReview") {
    const runId = await read("runtimeRunId", "");
    if (!runId) return;
    return { action, runId };
  }
  if (action === "runtimeHistory" || action === "qualificationHistory")
    return valid() ? { action } : undefined;
  if (action === "runtimeCompare" || action === "statementCompare") {
    const before = await read("runtimeBeforeId", "");
    if (!before) return;
    const after = await read("runtimeAfterId", "");
    if (!after) return;
    return { action, before, after };
  }
  if (action === "runtimeJournal" || action === "runtimeEvidence") {
    const runId = await read("runtimeRunId", "");
    if (!runId) return;
    return { action, runId };
  }
  if (action === "executionManifest") {
    const config = await read("configFile", "persistivo.json");
    if (!config) return;
    const draft = await read("planFile", "rehearsal-draft.json");
    if (!draft) return;
    return { action, config, draft };
  }
  if (action === "runtimePreflight") {
    const file = await read("planFile", "rehearsal-draft.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "recovery") {
    const file = await read("recoveryFile", "recovery-down.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "integrity") {
    const file = await read("integrityFile", "integrity-good.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "journal") {
    const file = await read("journalFile", "run-journal.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "plan") {
    const config = await read("configFile", "persistivo.json");
    if (!config) return;
    const draft = await read("planFile", "rehearsal-draft.json");
    if (!draft) return;
    return { action, config, draft };
  }
  if (action === "configured" || action === "ledger") {
    const config = await read("configFile", "persistivo.json");
    if (!config) return;
    if (action === "configured") return { action, config };
    const file = await read("ledgerFile", "ledger.json");
    if (!file) return;
    return { action, config, file };
  }
  if (action === "catalog") {
    const file = await read("catalogFile", "catalog.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "capture") {
    const file = await read("captureFile", "catalog-capture.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "evidence") {
    const file = await read("evidenceFile", "evidence.json");
    if (!file) return;
    return { action, file };
  }
  if (action === "baseline") {
    const before = await read("baselineFile", "baseline.json");
    if (!before) return;
    const after = await read("currentFile", "current.json");
    if (!after) return;
    return { action, before, after };
  }
  const before = await read("beforeFile", "before.json");
  if (!before) return;
  const after = await read("afterFile", "after.json");
  if (!after) return;
  return { action, before, after };
}
export async function runWorkflow(
  root: string,
  request: Request,
): Promise<State> {
  switch (request.action) {
    case "analyze":
      return {
        kind: "result",
        report: await discover(root, request.directory, request.version),
      };
    case "configured": {
      const { project, report } = await analyzeProject(root, request.config);
      return { kind: "result", report, configSha256: project.configSha256 };
    }
    case "executionManifest":
      return {
        kind: "metadata",
        metadata: {
          kind: "executionManifest",
          data: await executionManifestSummary(
            root,
            request.config,
            request.draft,
          ),
        },
      };
    case "runtimeEvidence":
      return {
        kind: "metadata",
        metadata: {
          kind: "runtimeEvidence",
          data: await readRuntimeEvidence(root, request.runId),
        },
      };
    case "nativeManifest": {
      const m = await generateNativeManifest(root, request.file);
      return {
        kind: "metadata",
        metadata: { kind: "nativeManifest", data: { files: m.entries.length } },
      };
    }
    case "nativeLedger":
      return {
        kind: "metadata",
        metadata: {
          kind: "frameworkLedger",
          data: await nativeLedgerReview(root, request.file, request.ledger),
        },
      };
    case "projectReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "projectReview",
          data: await reviewIndexedProject(root, request.file, request.id),
        },
      };
    case "retentionReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "retentionReview",
          data: await retentionReview(root, request.file),
        },
      };
    case "frameworkAnalyze":
      return {
        kind: "metadata",
        metadata: {
          kind: "frameworkAnalyze",
          data: await frameworkSummary(root, request.file),
        },
      };
    case "frameworkLedger":
      return {
        kind: "metadata",
        metadata: {
          kind: "frameworkLedger",
          data: await frameworkLedgerReview(root, request.file, request.ledger),
        },
      };
    case "exchangeReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "exchangeReview",
          data: await exchangeSummary(root, request.file),
        },
      };
    case "policyReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "policyReview",
          data: await reviewProjectPolicy(root, request.config, request.file),
        },
      };
    case "boundStatementReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "boundStatementReview",
          data: await readBoundStatementJournal(root, request.runId),
        },
      };
    case "statementCompare":
      return {
        kind: "metadata",
        metadata: {
          kind: "statementCompare",
          data: compareStatementRuns(
            await readStatementJournal(root, request.before),
            await readStatementJournal(root, request.after),
          ),
        },
      };
    case "qualificationHistory":
      return {
        kind: "metadata",
        metadata: {
          kind: "qualificationHistory",
          data: await qualificationHistory(root),
        },
      };
    case "suiteReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "suiteReview",
          data: await reviewQualificationSuiteFile(root, request.file),
        },
      };
    case "releasePrepare": {
      const d = await prepareReleaseDossier(root, request.file);
      return {
        kind: "metadata",
        metadata: {
          kind: "releasePrepare",
          data: {
            offlineReportSha256: d.offlineReportSha256,
            configSha256: d.project.sha256,
          },
        },
      };
    }
    case "releaseReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "releaseReview",
          data: await reviewReleaseDossier(root, request.file),
        },
      };
    case "projectPortfolio":
      return {
        kind: "metadata",
        metadata: {
          kind: "projectPortfolio",
          data: await reviewProjectPortfolio(root, request.file),
        },
      };
    case "statementReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "statementReview",
          data: await readStatementJournal(root, request.runId),
        },
      };
    case "gooseReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "gooseReview",
          data: await reviewGoose(root, request.file),
        },
      };
    case "nativeState":
      return {
        kind: "metadata",
        metadata: {
          kind: "nativeState",
          data: await nativeStateReview(root, request.file, request.ledger),
        },
      };
    case "archiveRemoval":
      return {
        kind: "metadata",
        metadata: {
          kind: "archiveRemoval",
          data: await previewArchiveRemoval(root, request.file),
        },
      };
    case "bundleReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "bundleReview",
          data: await importExchangeBundle(root, request.file),
        },
      };
    case "typedReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "typedReview",
          data: await readTypedExecutionJournal(root, request.runId),
        },
      };
    case "typedMigration":
      return {
        kind: "metadata",
        metadata: {
          kind: "typedMigration",
          data: await typedMigrationSummary(root, request.file),
        },
      };
    case "independentPlan":
      return {
        kind: "metadata",
        metadata: {
          kind: "independentPlan",
          data: await independentPlan(root, request.file),
        },
      };
    case "independentReview":
      return {
        kind: "metadata",
        metadata: {
          kind: "independentReview",
          data: await attachCleanupReview(
            root,
            await readIndependentJournal(root, request.runId),
          ),
        },
      };
    case "runtimeHistory":
      return {
        kind: "metadata",
        metadata: { kind: "runtimeHistory", data: await runtimeHistory(root) },
      };
    case "runtimeCompare":
      return {
        kind: "metadata",
        metadata: {
          kind: "runtimeCompare",
          data: await compareRuntimeRuns(root, request.before, request.after),
        },
      };
    case "runtimeJournal":
      return {
        kind: "metadata",
        metadata: {
          kind: "runtimeJournal",
          data: await attachCleanupReview(
            root,
            await readRuntimeJournal(root, request.runId),
          ),
        },
      };
    case "runtimePreflight":
      return {
        kind: "metadata",
        metadata: {
          kind: "runtimePreflight",
          data: await runtimePreflight(root, request.file),
        },
      };
    case "recovery":
      return {
        kind: "metadata",
        metadata: {
          kind: "recovery",
          data: await recoverySummary(root, request.file),
        },
      };
    case "integrity":
      return {
        kind: "metadata",
        metadata: {
          kind: "integrity",
          data: await integritySummary(root, request.file),
        },
      };
    case "journal":
      return {
        kind: "metadata",
        metadata: {
          kind: "journal",
          data: await journalSummary(root, request.file),
        },
      };
    case "plan":
      return {
        kind: "metadata",
        metadata: {
          kind: "plan",
          data: await planSummary(root, request.config, request.draft),
        },
      };
    case "capture":
      return {
        kind: "metadata",
        metadata: {
          kind: "capture",
          data: await captureSummary(root, request.file),
        },
      };
    case "catalog":
      return {
        kind: "metadata",
        metadata: {
          kind: "catalog",
          data: await catalogSummary(root, request.file),
        },
      };
    case "compare":
      return {
        kind: "metadata",
        metadata: {
          kind: "compare",
          data: await schemaSummary(root, request.before, request.after),
        },
      };
    case "evidence":
      return {
        kind: "metadata",
        metadata: {
          kind: "evidence",
          data: await evidenceSummary(root, request.file),
        },
      };
    case "baseline":
      return {
        kind: "metadata",
        metadata: {
          kind: "baseline",
          data: await baselineSummary(root, request.before, request.after),
        },
      };
    case "ledger":
      return {
        kind: "metadata",
        metadata: {
          kind: "ledger",
          data: await ledgerSummary(root, request.config, request.file),
        },
      };
  }
}
