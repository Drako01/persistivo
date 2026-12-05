import { operationActions, type OperationAction } from "./actions.js";
import type { MessageKey } from "./i18n.js";
export const operationGroups: readonly {
  label: MessageKey;
  actions: readonly OperationAction[];
}[] = [
  {
    label: "groupMigrations",
    actions: [
      "configured",
      "nativeManifest",
      "nativeLedger",
      "nativeState",
      "gooseReview",
      "projectReview",
      "projectPortfolio",
      "frameworkAnalyze",
      "frameworkLedger",
      "ledger",
      "policyReview",
      "executionManifest",
      "typedMigration",
      "engineAnalyze",
      "engineLedger",
      "engineProject",
      "enginePolicy",
      "engineFramework",
      "engineFrameworkSetup",
      "frameworkDiscover",
      "frameworkPhases",
      "liquibaseTextManifest",
      "sqlServerFramework",
      "sqlServerBatches",
      "scopedExchangeExport",
    ],
  },
  {
    label: "groupSchema",
    actions: [
      "catalog",
      "capture",
      "compare",
      "sourceCapture",
      "engineCapabilities",
      "sqliteCatalog",
      "relationalSource",
      "relationalDrift",
      "mongoMetadataCompare",
      "sqlServerMetadataCompare",
      "relationalCatalog",
    ],
  },
  {
    label: "groupRehearsal",
    actions: [
      "plan",
      "runtimePreflight",
      "integrity",
      "recovery",
      "independentPlan",
      "workspacePlan",
      "workspaceRecoveryPlan",
      "workspaceRehearse",
      "workspaceIndependent",
      "relationalPlan",
      "mongoFixturePlan",
      "mongoRehearse",
      "mongoIndependent",
      "sqlServerFixturePlan",
      "sqlServerRehearse",
      "sqlServerIndependent",
      "relationalRehearse",
    ],
  },
  {
    label: "groupEvidence",
    actions: [
      "evidence",
      "baseline",
      "journal",
      "runtimeJournal",
      "runtimeEvidence",
      "runtimeHistory",
      "retentionReview",
      "archiveRemoval",
      "runtimeCompare",
      "independentReview",
      "typedReview",
      "statementReview",
      "boundStatementReview",
      "statementCompare",
      "qualificationHistory",
      "suiteReview",
      "exchangeReview",
      "bundleReview",
      "workspaceBoundReview",
      "workspaceRecoveryReview",
      "workspaceIndependentReview",
      "workspaceCleanup",
      "relationalJournal",
      "m9Journal",
      "m9Source",
      "enterpriseReview",
      "enterprisePolicy",
      "enterprisePortfolio",
      "nativeConsumerImport",
      "nativeConsumerExport",
      "m9Cleanup",
      "relationalEvidence",
      "m5Review",
      "relationalCompare",
      "relationalHistory",
      "relationalCleanup",
    ],
  },
  {
    label: "groupRelease",
    actions: ["releasePrepare", "releaseReview", "relationalGate"],
  },
];
export function assertOperationCoverage() {
  const actions = operationGroups.flatMap((g) => g.actions);
  if (
    actions.length !== new Set(actions).size ||
    actions.length !== operationActions.length - 1 ||
    operationActions.some((a) => a !== "analyze" && !actions.includes(a))
  )
    throw Error("OPERATION_GROUP_COVERAGE");
}
