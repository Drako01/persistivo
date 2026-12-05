export const operationActions = [
  "analyze",
  "configured",
  "catalog",
  "compare",
  "ledger",
  "evidence",
  "baseline",
  "capture",
  "plan",
  "journal",
  "integrity",
  "recovery",
  "runtimePreflight",
  "executionManifest",
  "runtimeJournal",
  "runtimeEvidence",
  "runtimeHistory",
  "runtimeCompare",
  "independentPlan",
  "independentReview",
  "typedMigration",
  "typedReview",
  "frameworkAnalyze",
  "frameworkLedger",
  "exchangeReview",
  "nativeManifest",
  "nativeLedger",
  "projectReview",
  "retentionReview",
  "statementReview",
  "gooseReview",
  "nativeState",
  "archiveRemoval",
  "bundleReview",
  "policyReview",
  "boundStatementReview",
  "statementCompare",
  "qualificationHistory",
  "suiteReview",
  "releasePrepare",
  "releaseReview",
  "projectPortfolio",
  "workspacePlan",
  "workspaceRecoveryPlan",
  "workspaceRehearse",
  "workspaceIndependent",
  "workspaceBoundReview",
  "workspaceRecoveryReview",
  "workspaceIndependentReview",
  "workspaceCleanup",
  "sourceCapture",
  "engineCapabilities",
  "engineAnalyze",
  "sqliteCatalog",
  "relationalPlan",
  "relationalRehearse",
  "relationalJournal",
  "relationalSource",
  "relationalDrift",
  "relationalCatalog",
  "engineLedger",
  "relationalEvidence",
  "m5Review",
  "relationalCompare",
  "relationalHistory",
  "relationalGate",
  "relationalCleanup",
  "engineProject",
  "enginePolicy",
  "engineFramework",
  "engineFrameworkSetup",
  "frameworkDiscover",
  "frameworkPhases",
  "liquibaseTextManifest",
  "sqlServerFramework",
  "sqlServerBatches",
  "mongoMetadataCompare",
      "sqlServerMetadataCompare",
  "mongoFixturePlan",
  "mongoRehearse",
  "mongoIndependent",
  "sqlServerFixturePlan",
  "sqlServerRehearse",
  "sqlServerIndependent",
  "m9Journal",
  "m9History",
  "m9RestoreReview",
  "m9Source",
  "enterpriseReview",
  "enterpriseGate",
  "enterpriseHarnessConfig",
  "enterprisePolicy",
      "enterprisePortfolio",
  "nativeConsumerImport",
  "nativeConsumerExport",
  "m9Cleanup",
  "scopedExchangeExport",
] as const;
export const previewActions = [
  "previewJson",
  "previewMarkdown",
  "previewJUnit",
] as const;
export type OperationAction = (typeof operationActions)[number];
export type PreviewAction = (typeof previewActions)[number];
export type Action = OperationAction | PreviewAction;
export function parseAction(value: unknown, nonce: string): Action | undefined {
  if (
    !/^[a-f0-9]{32}$/.test(nonce) ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  )
    return;
  const row = value as Record<string, unknown>;
  if (
    Object.keys(row).length !== 2 ||
    !Object.hasOwn(row, "action") ||
    !Object.hasOwn(row, "nonce") ||
    row.nonce !== nonce ||
    typeof row.action !== "string"
  )
    return;
  return [...operationActions, ...previewActions].find(
    (action) => action === row.action,
  );
}
export function isPreview(action: Action): action is PreviewAction {
  return previewActions.some((a) => a === action);
}

export const postgresActions = [
  "workspacePlan",
  "workspaceRecoveryPlan",
  "workspaceRehearse",
  "workspaceIndependent",
  "workspaceBoundReview",
  "workspaceRecoveryReview",
  "workspaceIndependentReview",
  "workspaceCleanup",
  "sourceCapture",
] as const;
export type PostgresAction = (typeof postgresActions)[number];
export function isPostgresAction(action: Action): action is PostgresAction {
  return postgresActions.some((x) => x === action);
}

export const relationalActions = [
  "engineCapabilities",
  "engineAnalyze",
  "sqliteCatalog",
  "relationalPlan",
  "relationalRehearse",
  "relationalJournal",
  "relationalSource",
  "relationalDrift",
  "relationalCatalog",
  "engineLedger",
  "relationalEvidence",
  "m5Review",
  "relationalCompare",
  "relationalHistory",
  "relationalGate",
  "relationalCleanup",
  "engineProject",
  "enginePolicy",
  "engineFramework",
  "engineFrameworkSetup",
  "frameworkDiscover",
  "frameworkPhases",
  "liquibaseTextManifest",
  "sqlServerFramework",
  "sqlServerBatches",
  "mongoMetadataCompare",
      "sqlServerMetadataCompare",
  "mongoFixturePlan",
  "mongoRehearse",
  "mongoIndependent",
  "sqlServerFixturePlan",
  "sqlServerRehearse",
  "sqlServerIndependent",
  "m9Journal",
  "m9History",
  "m9RestoreReview",
  "m9Source",
  "enterpriseReview",
  "enterpriseGate",
  "enterpriseHarnessConfig",
  "enterprisePolicy",
      "enterprisePortfolio",
  "nativeConsumerImport",
  "nativeConsumerExport",
  "m9Cleanup",
  "scopedExchangeExport",
] as const;
export type RelationalAction = (typeof relationalActions)[number];
export function isRelationalAction(action: Action): action is RelationalAction {
  return relationalActions.some((a) => a === action);
}
