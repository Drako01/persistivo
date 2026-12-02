import type { reviewProjectPolicy } from "../../adapters/src/policy-analysis.js";
import type { readBoundStatementJournal } from "../../adapters/src/statement-binding.js";
import type { compareStatementRuns } from "../../core/src/statement-evidence.js";
import type { qualificationHistory } from "../../adapters/src/qualification-history.js";
import type { reviewQualificationSuiteFile } from "../../adapters/src/qualification-suite.js";
import type { reviewReleaseDossier } from "../../adapters/src/release-dossier.js";
import type { reviewProjectPortfolio } from "../../adapters/src/project-index-analysis.js";
import type { readStatementJournal } from "../../adapters/src/statement-store.js";
import type { reviewGoose } from "../../adapters/src/goose-analysis.js";
import type { nativeStateReview } from "../../adapters/src/native-framework-analysis.js";
import type { previewArchiveRemoval } from "../../adapters/src/archive-retention.js";
import type { importExchangeBundle } from "../../adapters/src/ecosystem-bundle-analysis.js";
import type {
  reviewIndexedProject,
  retentionReview,
} from "../../adapters/src/project-index-analysis.js";
import type { nativeLedgerReview } from "../../adapters/src/native-framework-analysis.js";
import type {
  frameworkSummary,
  frameworkLedgerReview,
} from "../../adapters/src/framework-analysis.js";
import type { exchangeSummary } from "../../adapters/src/ecosystem-exchange.js";
import type {
  catalogSummary,
  ledgerSummary,
  schemaSummary,
} from "../../adapters/src/metadata-analysis.js";
import type {
  evidenceSummary,
  baselineSummary,
} from "../../adapters/src/evidence-analysis.js";
import type { captureSummary } from "../../adapters/src/catalog-capture-analysis.js";
import type { planSummary } from "../../adapters/src/rehearsal-analysis.js";
import type { journalSummary } from "../../adapters/src/journal-analysis.js";
import type { executionManifestSummary } from "../../adapters/src/execution-manifest.js";
import type { readTypedExecutionJournal } from "../../adapters/src/typed-execution-store.js";
import type { typedMigrationSummary } from "../../adapters/src/typed-migration-analysis.js";
import type { independentPlan } from "../../adapters/src/independent-plan.js";
import type { readIndependentJournal } from "../../adapters/src/independent-journal-store.js";
import type {
  readRuntimeEvidence,
  runtimeHistory,
  compareRuntimeRuns,
} from "../../adapters/src/runtime-evidence-store.js";
import type { readRuntimeJournal } from "../../adapters/src/runtime-journal-store.js";
import type { runtimePreflight } from "../../adapters/src/runtime-preflight.js";
import type { recoverySummary } from "../../adapters/src/recovery-analysis.js";
import type { integritySummary } from "../../adapters/src/integrity-analysis.js";
import type { MessageKey } from "./i18n.js";
export type Metadata =
  | { kind: "catalog"; data: Awaited<ReturnType<typeof catalogSummary>> }
  | { kind: "compare"; data: Awaited<ReturnType<typeof schemaSummary>> }
  | { kind: "ledger"; data: Awaited<ReturnType<typeof ledgerSummary>> }
  | { kind: "evidence"; data: Awaited<ReturnType<typeof evidenceSummary>> }
  | { kind: "baseline"; data: Awaited<ReturnType<typeof baselineSummary>> }
  | { kind: "capture"; data: Awaited<ReturnType<typeof captureSummary>> }
  | { kind: "plan"; data: Awaited<ReturnType<typeof planSummary>> }
  | { kind: "journal"; data: Awaited<ReturnType<typeof journalSummary>> }
  | { kind: "integrity"; data: Awaited<ReturnType<typeof integritySummary>> }
  | { kind: "recovery"; data: Awaited<ReturnType<typeof recoverySummary>> }
  | {
      kind: "runtimePreflight";
      data: Awaited<ReturnType<typeof runtimePreflight>>;
    }
  | {
      kind: "executionManifest";
      data: Awaited<ReturnType<typeof executionManifestSummary>>;
    }
  | {
      kind: "runtimeJournal";
      data: Awaited<ReturnType<typeof readRuntimeJournal>>;
    }
  | {
      kind: "runtimeEvidence";
      data: Awaited<ReturnType<typeof readRuntimeEvidence>>;
    }
  | { kind: "runtimeHistory"; data: Awaited<ReturnType<typeof runtimeHistory>> }
  | {
      kind: "runtimeCompare";
      data: Awaited<ReturnType<typeof compareRuntimeRuns>>;
    }
  | {
      kind: "independentPlan";
      data: Awaited<ReturnType<typeof independentPlan>>;
    }
  | {
      kind: "independentReview";
      data: Awaited<ReturnType<typeof readIndependentJournal>>;
    }
  | {
      kind: "typedMigration";
      data: Awaited<ReturnType<typeof typedMigrationSummary>>;
    }
  | {
      kind: "typedReview";
      data: Awaited<ReturnType<typeof readTypedExecutionJournal>>;
    }
  | {
      kind: "frameworkAnalyze";
      data: Awaited<ReturnType<typeof frameworkSummary>>;
    }
  | {
      kind: "frameworkLedger";
      data:
        | Awaited<ReturnType<typeof frameworkLedgerReview>>
        | Awaited<ReturnType<typeof nativeLedgerReview>>;
    }
  | { kind: "nativeManifest"; data: { files: number } }
  | {
      kind: "projectReview";
      data: Awaited<ReturnType<typeof reviewIndexedProject>>;
    }
  | {
      kind: "retentionReview";
      data: Awaited<ReturnType<typeof retentionReview>>;
    }
  | {
      kind: "exchangeReview";
      data: Awaited<ReturnType<typeof exchangeSummary>>;
    }
  | {
      kind: "statementReview";
      data: Awaited<ReturnType<typeof readStatementJournal>>;
    }
  | { kind: "gooseReview"; data: Awaited<ReturnType<typeof reviewGoose>> }
  | { kind: "nativeState"; data: Awaited<ReturnType<typeof nativeStateReview>> }
  | {
      kind: "archiveRemoval";
      data: Awaited<ReturnType<typeof previewArchiveRemoval>>;
    }
  | {
      kind: "bundleReview";
      data: Awaited<ReturnType<typeof importExchangeBundle>>;
    }
  | {
      kind: "policyReview";
      data: Awaited<ReturnType<typeof reviewProjectPolicy>>;
    }
  | {
      kind: "boundStatementReview";
      data: Awaited<ReturnType<typeof readBoundStatementJournal>>;
    }
  | { kind: "statementCompare"; data: ReturnType<typeof compareStatementRuns> }
  | {
      kind: "qualificationHistory";
      data: Awaited<ReturnType<typeof qualificationHistory>>;
    }
  | {
      kind: "suiteReview";
      data: Awaited<ReturnType<typeof reviewQualificationSuiteFile>>;
    }
  | {
      kind: "releasePrepare";
      data: { offlineReportSha256: string; configSha256: string };
    }
  | {
      kind: "releaseReview";
      data: Awaited<ReturnType<typeof reviewReleaseDossier>>;
    }
  | {
      kind: "projectPortfolio";
      data: Awaited<ReturnType<typeof reviewProjectPortfolio>>;
    };
export type Metric = { label: MessageKey; value: number | string | boolean };
const metric = (label: MessageKey, value: Metric["value"]): Metric => ({
  label,
  value,
});
const digest = (value: string) => (/^[a-f0-9]{64}$/.test(value) ? value : "—");
const count = (value: number | undefined) =>
  Number.isSafeInteger(value) && value! >= 0 ? value! : 0;
const ledgerCodes = [
  ["DUPLICATE_LOCAL", "duplicateLocal"],
  ["DUPLICATE_LEDGER", "duplicateLedger"],
  ["CHECKSUM_CHANGED", "checksumChanged"],
  ["MISSING_LOCAL", "missingLocal"],
  ["NOT_LISTED_AS_APPLIED", "notApplied"],
  ["REORDERED", "reordered"],
] as const;
// No arbitrary keys, free text, schema names, ledger filenames or SQL appear here.
export function presentMetadata(metadata: Metadata): Metric[] {
  if (metadata.kind === "policyReview") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.policySha256)),
      metric("findings", count(d.findings)),
      metric("waivedFindings", count(d.waived)),
      metric("criticalRisks", count(d.open.critical)),
      metric("highRisks", count(d.open.high)),
      metric("waiverExpired", count(d.statuses.expired)),
      metric("waiverForbidden", count(d.statuses.forbidden)),
      metric("waiverUnmatched", count(d.statuses["not-matched"])),
      metric("waiverAmbiguous", count(d.statuses.ambiguous)),
    ];
  }
  if (metadata.kind === "boundStatementReview") {
    const d = metadata.data;
    return [
      metric("chainDigest", digest(d.chainSha256)),
      metric("planDigest", digest(d.planSha256)),
      metric("plannedSteps", count(d.planned)),
      metric("observedSteps", count(d.completed)),
      metric("observedSnapshots", count(d.snapshots)),
      metric("expectedErrors", count(d.expectedErrors)),
      metric("typedParentMatched", d.parentMatched),
      metric("boundParentClean", d.parentClean),
      metric("claimsConsistent", d.claimsConsistent),
    ];
  }
  if (metadata.kind === "statementCompare") {
    const d = metadata.data;
    return [
      metric("beforeDigest", digest(d.beforeChainSha256)),
      metric("afterDigest", digest(d.afterChainSha256)),
      metric("comparable", d.comparable),
      ...(d.delta
        ? [
            metric("deltaCompleted", d.delta.completed),
            metric("deltaSnapshots", d.delta.snapshots),
            metric("deltaExpectedErrors", d.delta.expectedErrors),
          ]
        : []),
    ];
  }
  if (metadata.kind === "qualificationHistory") {
    const d = metadata.data.counts;
    return [
      metric("historyRuns", count(d.total)),
      metric("historyInterrupted", count(d.interrupted)),
      metric("historyCorrupt", count(d.corrupt)),
      metric("historyResidual", count(d.residual)),
      metric("historyUnknownResidual", count(d.unknownResidual)),
      metric("historyMatchedBindings", count(d.matchedBindings)),
    ];
  }
  if (metadata.kind === "suiteReview") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("configSummary", digest(d.configSha256)),
      metric("runtimeChecks", Object.keys(d.checks).length),
      metric("runtimePassed", Object.values(d.checks).filter(Boolean).length),
      metric("claimsConsistent", d.claimsConsistent),
    ];
  }
  if (metadata.kind === "releasePrepare") {
    const d = metadata.data;
    return [
      metric("configSummary", digest(d.configSha256)),
      metric("normalizedDigest", digest(d.offlineReportSha256)),
    ];
  }
  if (metadata.kind === "releaseReview") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("configSummary", digest(d.configSha256)),
      metric("gateMatched", count(d.counts.matched)),
      metric("gateBlocked", count(d.counts.blocked)),
      metric("gateInconsistent", count(d.counts.inconsistent)),
      metric("runtimeNotRun", count(d.counts.notRun)),
      metric("gateUnverified", count(d.counts.unverified)),
      metric("criticalRisks", count(d.staticOpen.critical)),
      metric("highRisks", count(d.staticOpen.high)),
    ];
  }
  if (metadata.kind === "projectPortfolio") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.indexSha256)),
      metric("projectCount", count(d.counts.total)),
      metric("portfolioReviewed", count(d.counts.reviewed)),
      metric("portfolioUnavailable", count(d.counts.unavailable)),
      metric("files", count(d.counts.files)),
      metric("bytes", count(d.counts.bytes)),
      metric("spans", count(d.counts.statements)),
      metric("unknownFiles", count(d.counts.unknown)),
      metric("criticalRisks", count(d.counts.critical)),
      metric("highRisks", count(d.counts.high)),
      metric("frameworkBlocked", count(d.counts.blocked)),
    ];
  }
  if (metadata.kind === "statementReview") {
    const d = metadata.data;
    return [
      metric("planDigest", digest(d.planSha256)),
      metric("chainDigest", digest(d.chainSha256)),
      metric("plannedSteps", count(d.planned)),
      metric("observedSteps", count(d.completed)),
      metric("expectedErrors", count(d.expectedErrors)),
      metric("observedSnapshots", count(d.snapshots)),
      metric("runtimeFailed", count(d.failed)),
      metric("runtimeUnknown", count(d.unknown)),
      metric("pendingStatement", d.pending),
      metric("interruptedRun", d.interrupted),
    ];
  }
  if (metadata.kind === "gooseReview") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("files", count(d.files.length)),
      metric("bytes", count(d.bytes)),
      metric("upStatements", count(d.upStatements)),
      metric("downStatements", count(d.downStatements)),
      metric(
        "criticalRisks",
        d.files.reduce((n, f) => n + f.up.critical + f.down.critical, 0),
      ),
      metric(
        "highRisks",
        d.files.reduce((n, f) => n + f.up.high + f.down.high, 0),
      ),
    ];
  }
  if (metadata.kind === "nativeState") {
    const d = metadata.data,
      base = [
        metric("manifestDigest", digest(d.manifestSha256)),
        metric("inputDigest", digest(d.stateSha256)),
      ];
    if ("counts" in d && d.counts)
      return [
        ...base,
        metric("frameworkUncomparable", count(d.counts.CHECKSUM_UNCOMPARABLE)),
        metric("notApplied", count(d.counts.NOT_APPLIED)),
        metric("missingLocal", count(d.counts.MISSING_LOCAL)),
        metric("reordered", count(d.counts.REORDERED)),
      ];
    if ("dirty" in d && typeof d.dirty === "boolean")
      return [
        ...base,
        metric("currentOrdinal", d.currentOrdinal ?? "—"),
        metric("dirtyState", d.dirty),
      ];
    if ("matchedHeads" in d && d.matchedHeads)
      return [
        ...base,
        metric("matchedHeads", count(d.matchedHeads.length)),
        metric("unknownHeads", count(d.unknownHeads)),
      ];
    return base;
  }
  if (metadata.kind === "archiveRemoval") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("normalizedDigest", digest(d.archiveSha256)),
      metric("bytes", count(d.bytes)),
    ];
  }
  if (metadata.kind === "bundleReview") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("normalizedDigest", digest(d.normalizedSha256)),
      metric("consumerCount", count(d.consumers)),
      metric("files", count(d.metrics.files)),
      metric("spans", count(d.metrics.statements)),
      metric("criticalRisks", count(d.metrics.critical)),
      metric("highRisks", count(d.metrics.high)),
    ];
  }
  if (metadata.kind === "executionManifest") {
    const d = metadata.data;
    return [
      metric("manifestDigest", digest(d.manifestSha256)),
      metric("planDigest", digest(d.planSha256)),
      metric("files", count(d.files)),
      metric("spans", count(d.statements)),
      metric("unknownFiles", count(d.unknownFiles)),
      metric("planBlockers", count(d.blockers)),
    ];
  }
  if (metadata.kind === "runtimeEvidence") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.evidenceSha256)),
      metric("chainDigest", digest(d.chainSha256)),
      metric("runtimePassed", count(d.counts.pass)),
      metric("runtimeFailed", count(d.counts.fail)),
      metric("runtimeNotRun", count(d.counts.notRun)),
      metric("residualResource", d.residual === true),
    ];
  }
  if (metadata.kind === "nativeManifest")
    return [metric("files", count(metadata.data.files))];
  if (metadata.kind === "projectReview") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.indexSha256)),
      metric("manifestDigest", digest(d.manifestSha256)),
      metric("projectCount", count(d.projectCount)),
      metric("files", count(d.files)),
      metric("spans", count(d.statements)),
      metric("frameworkBlocked", count(d.blocked)),
    ];
  }
  if (metadata.kind === "retentionReview") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.policySha256)),
      metric("retentionExpiry", count(d.reviewExpiry)),
      metric("retentionProtected", count(d.protected)),
    ];
  }
  if (metadata.kind === "frameworkAnalyze") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("normalizedDigest", digest(d.reportSha256)),
      metric("files", count(d.files)),
      metric("bytes", count(d.totalBytes)),
      metric("spans", count(d.statements)),
      metric("unknownFiles", count(d.unknownFiles)),
      metric("criticalRisks", count(d.critical)),
      metric("highRisks", count(d.high)),
      metric("dependencies", count(d.dependencies)),
      metric("cycles", count(d.cycles)),
      metric("frameworkBlocked", count(d.blocked)),
      metric("unresolved", count(d.missing)),
    ];
  }
  if (metadata.kind === "frameworkLedger") {
    const d = metadata.data;
    return [
      metric("ledgerDigest", digest(d.ledgerSha256)),
      metric("frameworkMatched", count(d.matched)),
      metric("duplicateLedger", count(d.counts.DUPLICATE)),
      metric("missingLocal", count(d.counts.MISSING_LOCAL)),
      metric("notApplied", count(d.counts.NOT_APPLIED)),
      metric("checksumChanged", count(d.counts.CHECKSUM_CHANGED)),
      metric("frameworkUncomparable", count(d.counts.CHECKSUM_UNCOMPARABLE)),
      metric("runtimeFailed", count(d.counts.FAILED)),
      metric("runtimeUnknown", count(d.counts.UNKNOWN_STATE)),
      metric("reordered", count(d.counts.REORDERED)),
    ];
  }
  if (metadata.kind === "exchangeReview") {
    const d = metadata.data,
      m = d.metrics;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("normalizedDigest", digest(d.normalizedSha256)),
      metric("files", count(m.files)),
      metric("spans", count(m.statements)),
      metric("unknownFiles", count(m.unknownFiles)),
      metric("criticalRisks", count(m.critical)),
      metric("highRisks", count(m.high)),
      metric("frameworkBlocked", count(m.blocked)),
    ];
  }
  if (metadata.kind === "typedReview") {
    const d = metadata.data;
    return [
      metric("chainDigest", digest(d.chainSha256)),
      metric("journalEvents", count(d.entries)),
      metric("typedCompleted", count(d.completed)),
      metric("interruptedRun", d.interrupted === true),
      metric("typedUncertain", d.uncertain === true),
      metric("typedParentMatched", d.parent === "MATCHED"),
    ];
  }
  if (metadata.kind === "typedMigration") {
    const d = metadata.data;
    return [
      metric("planDigest", digest(d.planSha256)),
      metric("typedGroups", count(d.groups)),
      metric("typedCommits", count(d.commits)),
      metric("typedRollbacks", count(d.rollbacks)),
      metric("typedFailures", count(d.expectedFailures)),
      metric("typedBlocked", d.blocked === true),
      metric("fixtureRows", count(d.rows)),
    ];
  }
  if (metadata.kind === "independentPlan") {
    const d = metadata.data;
    return [
      metric("planDigest", digest(d.planSha256)),
      metric("independentTargets", count(d.targets)),
      metric("independentCpu", count(d.perTarget.cpuMillis)),
      metric("independentMemory", count(d.perTarget.memoryMiB)),
      metric("independentDisk", count(d.perTarget.diskMiB)),
      metric("archiveLimit", count(d.archiveMaxBytes)),
    ];
  }
  if (metadata.kind === "independentReview") {
    const d = metadata.data;
    return [
      metric("chainDigest", digest(d.chainSha256)),
      metric("journalEvents", count(d.entries)),
      metric("interruptedRun", d.interrupted === true),
      metric("originResidual", d.originResidual === true),
      metric("destinationResidual", d.destinationResidual === true),
      metric("snapshotMatch", d.snapshotsMatch === true),
    ];
  }
  if (metadata.kind === "runtimeHistory") {
    const d = metadata.data;
    return [
      metric("historyRuns", count(d.counts.total)),
      metric("historyInterrupted", count(d.counts.interrupted)),
      metric("historyCorrupt", count(d.counts.corrupt)),
      metric("historyResidual", count(d.counts.residual)),
      metric("historyEvidence", count(d.counts.evidence)),
    ];
  }
  if (metadata.kind === "runtimeCompare") {
    const d = metadata.data;
    return [
      metric("comparable", d.comparable === true),
      metric("runtimeRegressions", count(d.counts.regression)),
      metric("runtimeResolved", count(d.counts.resolved)),
      metric("runtimeUnknown", count(d.counts.unknown)),
    ];
  }
  if (metadata.kind === "runtimeJournal") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.configSha256)),
      metric("chainDigest", digest(d.chainSha256)),
      metric("journalEvents", count(d.entries)),
      metric("interruptedRun", d.interrupted === true),
      metric("residualResource", d.residual === true),
      metric("cleanupClaimed", d.claimedCleanup === "CLEANED"),
    ];
  }
  if (metadata.kind === "runtimePreflight") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.configSha256)),
      metric("runtimeChecks", count(d.checks)),
      metric("runtimePassed", count(d.passed)),
      metric("runtimeReviewReady", d.readyForReview === true),
    ];
  }
  if (metadata.kind === "recovery") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("fixtureDigest", digest(d.fixtureSha256)),
      metric("contractDigest", digest(d.contractSha256)),
      metric("simulatedMutations", count(d.appliedMutations)),
      metric("recoveredMutations", count(d.recoveredMutations)),
      metric(
        "recoveryResult",
        ["PASS", "FAIL", "INCONCLUSIVE"].includes(d.simulationResult)
          ? d.simulationResult
          : "—",
      ),
      metric(
        "preservationResult",
        ["PASS", "FAIL", "INCONCLUSIVE"].includes(d.preservation)
          ? d.preservation
          : "—",
      ),
      metric("syntheticPassed", count(d.counts.pass)),
      metric("syntheticFailed", count(d.counts.fail)),
      metric("syntheticUnknown", count(d.counts.inconclusive)),
      metric("simulationComplete", d.simulationComplete),
      metric(
        "recoveryEquivalent",
        d.simulationComplete && d.comparison.result === "PASS",
      ),
      metric("separateRestore", d.separateRestoreTarget),
      ...(d.compatibility
        ? [
            metric("legacyCompatible", d.compatibility.legacyCompatible),
            metric("newCompatible", d.compatibility.newCompatible),
            metric("contractAllowed", d.compatibility.contractAllowed),
          ]
        : []),
    ];
  }
  if (metadata.kind === "integrity") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("fixtureDigest", digest(d.fixtureSha256)),
      metric("contractDigest", digest(d.contractSha256)),
      metric("integrityChecks", count(d.assertionCount)),
      metric("syntheticPassed", count(d.counts.pass)),
      metric("syntheticFailed", count(d.counts.fail)),
      metric("syntheticUnknown", count(d.counts.inconclusive)),
      metric("simulatedMutations", count(d.appliedMutations)),
      metric("simulationComplete", d.simulationComplete === true),
    ];
  }
  if (metadata.kind === "journal") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("planDigest", digest(d.planSha256)),
      metric("journalEvents", count(d.events)),
      metric("completedStatements", count(d.completedStatements)),
      metric("failedStatements", count(d.failedStatements)),
      metric("interruptedRun", d.interrupted === true),
      metric("residualResource", d.residual === true),
      metric("resourceUncertain", d.resourceUncertain === true),
      metric("cleanupClaimed", d.claimedCleanup === true),
      metric("cancelRequested", d.cancelRequested === true),
    ];
  }
  if (metadata.kind === "plan") {
    const d = metadata.data;
    return [
      metric("planDigest", digest(d.planSha256)),
      metric("fixtureDigest", digest(d.fixtureSha256)),
      metric("files", count(d.files)),
      metric("spans", count(d.statements)),
      metric("criticalRisks", count(d.critical)),
      metric("planBlockers", count(d.blockers.length)),
      metric("fixtureRows", count(d.fixtureRows)),
      metric("runSeconds", count(d.runSeconds)),
    ];
  }
  if (metadata.kind === "catalog") {
    const d = metadata.data;
    return [
      metric(
        "versionLabel",
        /^\d{1,2}(?:\.\d{1,3}){0,2}$/.test(d.version) ? d.version : "—",
      ),
      metric("inputDigest", digest(d.inputSha256)),
      metric("normalizedDigest", digest(d.normalizedSha256)),
      ...(
        [
          "tables",
          "columns",
          "constraints",
          "indexes",
          "dependencies",
          "unresolved",
        ] as const
      ).map((key) => metric(key, count(d[key]))),
      metric("cycles", count(d.cycleOrBlocked)),
      metric("cycleGroups", count(d.cycleGroups)),
      metric("cycleDependents", count(d.cycleDependents)),
      metric("unresolvedDependents", count(d.unresolvedDependents)),
    ];
  }
  if (metadata.kind === "capture") {
    const d = metadata.data;
    return [
      metric(
        "versionLabel",
        /^\d{1,2}(?:\.\d{1,3}){0,2}$/.test(d.version) ? d.version : "—",
      ),
      metric("inputDigest", digest(d.inputSha256)),
      metric("normalizedDigest", digest(d.normalizedSha256)),
      metric("catalogObjects", count(d.objects)),
      ...(
        [
          "tables",
          "columns",
          "constraints",
          "indexes",
          "dependencies",
          "unresolved",
        ] as const
      ).map((key) => metric(key, count(d[key]))),
      metric("cycles", count(d.cycleOrBlocked)),
      ...(
        [
          "otherRelations",
          "unsupportedConstraints",
          "unsupportedIndexes",
        ] as const
      ).map((key) => metric(key, count(d.omitted[key]))),
    ];
  }
  if (metadata.kind === "compare") {
    const d = metadata.data;
    return [
      metric("beforeDigest", digest(d.beforeSha256)),
      metric("afterDigest", digest(d.afterSha256)),
      metric("comparable", d.comparable === true),
      metric("changedMetadata", count(d.counts["metadata-changed"])),
      metric("onlyBefore", count(d.counts["only-before"])),
      metric("onlyAfter", count(d.counts["only-after"])),
    ];
  }
  if (metadata.kind === "evidence") {
    const d = metadata.data;
    return [
      metric("inputDigest", digest(d.inputSha256)),
      metric("normalizedDigest", digest(d.normalizedSha256)),
      metric("files", count(d.summary.files)),
      metric("findings", count(d.summary.findings)),
      metric("unknownFiles", count(d.summary.unknownFiles)),
      metric("criticalRisks", count(d.summary.severity.critical)),
      metric("highRisks", count(d.summary.severity.high)),
    ];
  }
  if (metadata.kind === "baseline") {
    const d = metadata.data;
    return [
      metric("beforeDigest", digest(d.beforeSha256)),
      metric("afterDigest", digest(d.afterSha256)),
      metric("comparable", d.comparable === true),
      ...(
        [
          "unchanged",
          "added",
          "removed",
          "modified",
          "ambiguous",
          "conflicting",
          "existingFindings",
          "newFindings",
          "unknownFindings",
        ] as const
      ).map((key) => metric(key, count(d.counts[key]))),
    ];
  }
  return [
    metric("ledgerDigest", digest(metadata.data.ledgerSha256)),
    ...ledgerCodes.map(([code, label]) =>
      metric(label, count(metadata.data.counts[code])),
    ),
  ];
}
