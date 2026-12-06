import { createHash } from "node:crypto";
import { panelBrandStyles, panelBrandMark } from "./panel-brand.js";
import { sourceProfileCopy } from "./source-profile-copy.js";
import { renderApproval, type ApprovalView } from "./approval-review.js";
import { panelClient } from "./panel-client.js";
import { operationActions } from "./actions.js";
import { historyCopy, historyTarget } from "./history-controls.js";
import { credentialCopy } from "./credential-copy.js";
import {
  projectCopy,
  projectRecommendation,
  environmentKind,
} from "./project-context.js";
import type { ProjectSelection } from "../../adapters/src/selected-project.js";
import { relationalFailureMessage } from "./relational-failure.js";
import type { RelationalFailure } from "../../core/src/relational-failure.js";
import { exportCopy } from "./result-export.js";
import { renderDependencyView } from "./dependency-view.js";
import {
  controlCopy,
  type OperationPhase,
  type parseRuntimeProgress,
  type NavigationState,
} from "./product-controls.js";
import {
  tableCopy,
  resultFilterValues,
  localizeProductResult,
  type ProductResult,
} from "./product-result.js";
import type { discover } from "../../adapters/src/discovery.js";
import { messages, type Locale } from "./i18n.js";
import {
  actionView,
  views,
  viewLabel,
  viewDescription,
  navigationCopy,
} from "./product-navigation.js";
import {
  operationGroups,
  assertOperationCoverage,
} from "./operation-groups.js";
import { previewActions, type Action } from "./actions.js";
import { presentMetadata, type Metadata } from "./metadata-view.js";

export type Report = Awaited<ReturnType<typeof discover>>;
export type State =
  | { kind: "idle" | "blocked" | "noFolder" | "busy" | "changed" }
  | { kind: "result"; report: Report; configSha256?: string }
  | { kind: "metadata"; metadata: Metadata }
  | { kind: "product"; result: ProductResult; metadata?: Metadata }
  | { kind: "failed"; reason?: RelationalFailure };

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );
}

export function acceptsAnalyze(value: unknown, nonce: string): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).length === 2 &&
    record.action === "analyze" &&
    record.nonce === nonce
  );
}

export function render(
  locale: Locale,
  state: State,
  nonce: string,
  context: {
    project?: string;
    reviewScope?: string;
    cancelling?: boolean;
    phase?: OperationPhase;
    operation?: string;
    cancelled?: boolean;
    observed?: ReturnType<typeof parseRuntimeProgress>;
    sources?: readonly boolean[];
    navigation?: NavigationState;
    selection?: ProjectSelection;
    operationId?: string;
    pendingApproval?: ApprovalView;
  } = {},
): string {
  if (!/^[a-f0-9]{32}$/.test(nonce)) throw new Error("INVALID_NONCE");
  if (
    context.reviewScope !== undefined &&
    !/^[a-f0-9]{64}$/.test(context.reviewScope)
  )
    throw new Error("INVALID_REVIEW_SCOPE");
  if (state.kind === "product")
    state = { ...state, result: localizeProductResult(state.result, locale) };
  const t = messages(locale);
  const nav = navigationCopy(locale);
  const ctl = controlCopy[locale];
  const exp = exportCopy[locale];
  const pc = projectCopy[locale];
  const e = escapeHtml;
  const hasSources = context.sources?.some(Boolean) === true;
  const sourceButton = (index: number) =>
    context.sources?.[index]
      ? '<button type="button" data-source-index="' +
        index +
        '">' +
        e(ctl.openSource) +
        "</button>"
      : "";
  const status =
    state.kind === "failed" && state.reason
      ? relationalFailureMessage(locale, state.reason)
      : context.cancelling && state.kind === "busy"
        ? nav.cancelling
        : state.kind === "product"
          ? tableCopy[locale].notice
          : state.kind === "result"
            ? t.partial
            : state.kind === "metadata"
              ? [
                  "frameworkAnalyze",
                  "frameworkLedger",
                  "exchangeReview",
                  "nativeManifest",
                  "projectReview",
                  "retentionReview",
                  "gooseReview",
                  "nativeState",
                  "archiveRemoval",
                  "bundleReview",
                  "policyReview",
                  "projectPortfolio",
                ].includes(state.metadata.kind)
                ? t.frameworkNotice
                : [
                      "statementReview",
                      "boundStatementReview",
                      "statementCompare",
                    ].includes(state.metadata.kind)
                  ? t.statementNotice
                  : state.kind === "metadata" &&
                      [
                        "releasePrepare",
                        "releaseReview",
                        "suiteReview",
                        "qualificationHistory",
                      ].includes(state.metadata.kind)
                    ? t.releaseNotice
                    : state.kind === "metadata" &&
                        state.metadata.kind === "typedReview"
                      ? t.typedReviewNotice
                      : state.metadata.kind === "typedMigration"
                        ? t.typedMigrationNotice
                        : ["independentPlan", "independentReview"].includes(
                              state.metadata.kind,
                            )
                          ? t.independentNotice
                          : state.metadata.kind === "executionManifest"
                            ? t.manifestNotice
                            : [
                                  "runtimeEvidence",
                                  "runtimeHistory",
                                  "runtimeCompare",
                                ].includes(state.metadata.kind)
                              ? t.runtimeEvidenceNotice
                              : state.metadata.kind === "runtimeJournal"
                                ? t.runtimeJournalNotice
                                : state.metadata.kind === "runtimePreflight"
                                  ? t.runtimeNotice
                                  : state.metadata.kind === "recovery"
                                    ? t.recoveryNotice
                                    : state.metadata.kind === "integrity"
                                      ? t.integrityNotice
                                      : state.metadata.kind === "journal"
                                        ? t.journalBlocked
                                        : state.metadata.kind === "plan"
                                          ? t.planBlocked
                                          : [
                                                "evidence",
                                                "baseline",
                                                "capture",
                                              ].includes(state.metadata.kind)
                                            ? t.externalEvidence
                                            : t.metadata
              : t[state.kind];
  const disabled = ["blocked", "noFolder", "busy"].includes(state.kind);
  const report = state.kind === "result" ? state.report : undefined;
  const stats = report
    ? '<dl class="stats">' +
      [
        [t.files, report.migrations.length],
        [t.bytes, report.totalBytes],
        [t.duplicates, report.duplicates.length],
        [t.gaps, report.gaps.length],
        [t.criticalRisks, report.analysis?.severity.critical ?? 0],
        [t.highRisks, report.analysis?.severity.high ?? 0],
        [t.unknownFiles, report.analysis?.unknownFiles ?? 0],
      ]
        .map(
          ([label, count]) =>
            "<div><dt>" +
            e(String(label)) +
            "</dt><dd>" +
            Number(count).toLocaleString(locale) +
            "</dd></div>",
        )
        .join("") +
      "</dl>"
    : "";
  const rows =
    report?.migrations
      .map((file) => {
        const label =
          file.inspection.status === "partial"
            ? t.partialState
            : t[file.inspection.status];
        return (
          "<tr><td>" +
          e(file.relativePath) +
          "</td><td><code>" +
          e(file.sha256) +
          "</code></td><td>" +
          e(label) +
          "</td><td>" +
          file.inspection.spans.length +
          "</td></tr>"
        );
      })
      .join("") ?? "";
  const table = report
    ? "<section><h2>" +
      e(t.files) +
      "</h2>" +
      (rows
        ? '<div class="table" tabindex="0" role="region" aria-label="' +
          e(t.files) +
          '"><table><thead><tr>' +
          [t.path, t.hash, t.inspection, t.spans]
            .map((label) => '<th scope="col">' + e(label) + "</th>")
            .join("") +
          "</tr></thead><tbody>" +
          rows +
          "</tbody></table></div>"
        : "<p>" + e(t.empty) + "</p>") +
      "</section>"
    : "";
  const findings =
    report?.migrations.flatMap((file) =>
      (file.findings ?? []).map((f) => ({ file: file.relativePath, f })),
    ) ?? [];
  const findingRows = findings
    .slice(0, 200)
    .map(
      ({ file, f }, i) =>
        "<tr><td>" +
        e(file) +
        "</td><td>" +
        e(f.id) +
        "</td><td>" +
        e(t[f.severity]) +
        "</td><td>" +
        f.line +
        ":" +
        f.column +
        "</td>" +
        (hasSources ? "<td>" + sourceButton(i) + "</td>" : "") +
        "</tr>",
    )
    .join("");
  const detail = report
    ? "<section><h2>" +
      e(t.findings) +
      "</h2>" +
      (findingRows
        ? '<div class="table" tabindex="0" role="region" aria-label="' +
          e(t.findings) +
          '"><table><thead><tr>' +
          [
            t.path,
            t.rule,
            t.severity,
            t.location,
            ...(hasSources ? [ctl.openSource] : []),
          ]
            .map((label) => '<th scope="col">' + e(label) + "</th>")
            .join("") +
          "</tr></thead><tbody>" +
          findingRows +
          "</tbody></table></div>"
        : "<p>" + e(t.noFindings) + "</p>") +
      (findings.length > 200 ? "<p>" + e(t.detailsLimit) + "</p>" : "") +
      "</section>"
    : "";
  const button = (action: Action, label: string, id?: string) => {
    const view = action.startsWith("preview")
      ? "evidence"
      : actionView(action as import("./actions.js").OperationAction);
    return (
      "<button " +
      (id ? 'id="' + id + '" ' : "") +
      'type="button"' +
      (disabled
        ? ' disabled data-action="' + action + '" data-view="' + view + '"'
        : ' data-view="' + view + '" data-action="' + action + '"') +
      ">" +
      e(label) +
      "</button>"
    );
  };
  const actionLabels: Record<Action, string> = t;
  assertOperationCoverage();
  const operations = operationGroups
    .map(
      (g) =>
        '<section class="operation-group"><h2>' +
        e(t[g.label]) +
        '</h2><div class="actions">' +
        g.actions.map((a) => button(a, actionLabels[a])).join(" ") +
        "</div></section>",
    )
    .join("");
  const navigation =
    '<nav aria-label="' +
    e(nav.nav) +
    '"><button type="button" data-filter="all" aria-pressed="true">' +
    e(nav.all) +
    "</button>" +
    views
      .map(
        (v) =>
          '<button type="button" data-filter="' +
          v +
          '" aria-pressed="false">' +
          e(viewLabel(locale, v)) +
          "</button>",
      )
      .join("") +
    '</nav><label for="operation-search">' +
    e(nav.search) +
    '</label><input id="operation-search" type="search" maxlength="120"><p id="no-operations" role="status" hidden>' +
    e(nav.empty) +
    "</p>";
  const viewIntro =
    '<section class="view-intro" aria-live="polite">' +
    views
      .map(
        (v) =>
          '<div data-intro="' +
          v +
          '"><h2>' +
          e(viewLabel(locale, v)) +
          "</h2><p>" +
          e(viewDescription(locale, v)) +
          "</p></div>",
      )
      .join("") +
    "</section>";
  const sourceControls =
    '<section class="settings-group"><h2>' +
    e(viewLabel(locale, "environments")) +
    '</h2><div class="actions"><button type="button" data-view="environments" data-action="configureSource"' +
    (disabled ? " disabled" : "") +
    ">" +
    e(sourceProfileCopy[locale].title) +
    "</button></div></section>";
  const settingsControls =
    '<section class="settings-group"><h2>' +
    e(viewLabel(locale, "settings")) +
    '</h2><div class="actions"><button type="button" data-view="settings" data-action="languagePreference"' +
    (disabled ? " disabled" : "") +
    ">" +
    e(ctl.language) +
    '</button><button type="button" data-view="settings" data-action="removeReviewArchive"' +
    (disabled ? " disabled" : "") +
    ">" +
    e(ctl.remove) +
    '</button><button type="button" data-view="settings" data-action="manageCredential"' +
    (disabled ? " disabled" : "") +
    ">" +
    e(credentialCopy[locale].title) +
    "</button></div></section>";
  const phaseInfo =
    state.kind === "busy"
      ? '<p role="status"><strong>' +
        e(ctl.progress) +
        ":</strong> " +
        e(ctl[context.phase ?? "preparing"]) +
        (context.operation ? " · " + e(context.operation) : "") +
        (context.observed
          ? " · " +
            e(ctl.checkpoints) +
            ": " +
            context.observed.records.toLocaleString(locale) +
            " · " +
            e(context.observed.checkpoint)
          : "") +
        "</p>"
      : "";
  const approvalInfo =
    state.kind === "busy" && context.pendingApproval
      ? renderApproval(locale, context.pendingApproval, e, context.cancelling)
      : "";
  const cancellationInfo =
    context.cancelling || context.cancelled
      ? '<p role="status">' + e(ctl.residual) + "</p>"
      : "";
  const selection = context.selection,
    next = projectRecommendation(context.project, selection);
  const nextLabel =
    next === "selectProject"
      ? pc.choose
      : next === "onboarding"
        ? pc.setup
        : next === "analyzeSelected"
          ? pc.analyze
          : pc.review;
  const environment = environmentKind(
    context.operationId ??
      (state.kind === "product" ? state.result.action : undefined),
  );
  const projectContext =
    '<dl class="stats"><div><dt>' +
    e(pc.environment) +
    '</dt><dd class="metric">' +
    e(pc[environment]) +
    "</dd></div><div><dt>" +
    e(pc.engine) +
    '</dt><dd class="metric">' +
    e(
      selection?.status === "configured"
        ? selection.engine + " " + selection.version
        : nav.unselected,
    ) +
    "</dd></div><div><dt>" +
    e(pc.status) +
    '</dt><dd class="metric">' +
    e(selection ? pc[selection.status] : nav.unselected) +
    "</dd></div></dl>" +
    (selection?.status === "configured"
      ? "<p>" +
        e(selection.candidate ? pc.candidate : pc.unknown) +
        " · <code>" +
        e(selection.sha256) +
        "</code></p>"
      : "") +
    '<div class="actions"><button class="next-action" type="button" data-action="' +
    next +
    '"' +
    (disabled ? " disabled" : "") +
    ">" +
    e(pc.next) +
    ": " +
    e(nextLabel) +
    "</button></div>";
  const controls =
    '<div class="actions"><button type="button" data-action="selectProject"' +
    (disabled ? " disabled" : "") +
    ">" +
    e(t.select) +
    '</button><button type="button" data-action="onboarding"' +
    (disabled ? " disabled" : "") +
    ">" +
    e(nav.onboarding) +
    "</button>" +
    (state.kind === "busy"
      ? '<button type="button" data-action="cancelOperation"' +
        (context.cancelling ? " disabled" : "") +
        ">" +
        e(nav.cancel) +
        "</button>"
      : "") +
    "</div>";
  const previews = report
    ? "<section><p>" +
      e(t.previewNotice) +
      '</p><div class="actions">' +
      previewActions.map((a) => button(a, actionLabels[a])).join(" ") +
      "</div></section>"
    : "";
  const metadataRows =
    state.kind === "metadata"
      ? presentMetadata(state.metadata)
      : state.kind === "product" && state.metadata
        ? presentMetadata(state.metadata)
        : [];
  const metadataSection = metadataRows.length
    ? "<section><h2>" +
      e(
        state.kind === "metadata" &&
          [
            "frameworkAnalyze",
            "frameworkLedger",
            "exchangeReview",
            "nativeManifest",
            "projectReview",
            "retentionReview",
            "gooseReview",
            "nativeState",
            "archiveRemoval",
            "bundleReview",
            "policyReview",
            "projectPortfolio",
          ].includes(state.metadata.kind)
          ? t.frameworkNotice
          : state.kind === "metadata" &&
              [
                "statementReview",
                "boundStatementReview",
                "statementCompare",
              ].includes(state.metadata.kind)
            ? t.statementNotice
            : state.kind === "metadata" &&
                [
                  "releasePrepare",
                  "releaseReview",
                  "suiteReview",
                  "qualificationHistory",
                ].includes(state.metadata.kind)
              ? t.releaseNotice
              : state.kind === "metadata" &&
                  state.metadata.kind === "typedReview"
                ? t.typedReviewNotice
                : state.kind === "metadata" &&
                    state.metadata.kind === "typedMigration"
                  ? t.typedMigrationNotice
                  : state.kind === "metadata" &&
                      ["independentPlan", "independentReview"].includes(
                        state.metadata.kind,
                      )
                    ? t.independentNotice
                    : state.kind === "metadata" &&
                        state.metadata.kind === "executionManifest"
                      ? t.manifestNotice
                      : state.kind === "metadata" &&
                          [
                            "runtimeEvidence",
                            "runtimeHistory",
                            "runtimeCompare",
                          ].includes(state.metadata.kind)
                        ? t.runtimeEvidenceNotice
                        : state.kind === "metadata" &&
                            state.metadata.kind === "runtimeJournal"
                          ? t.runtimeJournalNotice
                          : state.kind === "metadata" &&
                              state.metadata.kind === "runtimePreflight"
                            ? t.runtimeNotice
                            : state.kind === "metadata" &&
                                state.metadata.kind === "recovery"
                              ? t.recoveryNotice
                              : state.kind === "metadata" &&
                                  state.metadata.kind === "integrity"
                                ? t.integrityNotice
                                : state.kind === "metadata" &&
                                    state.metadata.kind === "journal"
                                  ? t.journalBlocked
                                  : state.kind === "metadata" &&
                                      state.metadata.kind === "plan"
                                    ? t.planBlocked
                                    : [
                                          "evidence",
                                          "baseline",
                                          "capture",
                                        ].includes(
                                          state.kind === "metadata"
                                            ? state.metadata.kind
                                            : "",
                                        )
                                      ? t.externalEvidence
                                      : t.metadata,
      ) +
      '</h2><dl class="stats">' +
      metadataRows
        .map(
          ({ label, value }) =>
            "<div><dt>" +
            e(t[label]) +
            '</dt><dd class="metric">' +
            e(
              typeof value === "boolean"
                ? value
                  ? t.yes
                  : t.no
                : typeof value === "number"
                  ? value.toLocaleString(locale)
                  : value,
            ) +
            "</dd></div>",
        )
        .join("") +
      "</dl>" +
      (state.kind === "metadata"
        ? '<div class="actions"><button type="button" data-action="exportProduct">' +
          e(exp.export) +
          "</button></div>"
        : "") +
      "</section>"
    : "";
  const resultSection =
    state.kind === "product"
      ? '<section aria-label="' +
        e(tableCopy[locale].notice) +
        '"><h2>' +
        e(
          state.result.action === "onboarding"
            ? nav.onboarding
            : state.result.action === "configureSource"
              ? sourceProfileCopy[locale].title
              : state.result.action === "manageCredential"
                ? credentialCopy[locale].title
                : state.result.action === "removeReviewArchive"
                  ? ctl.remove
                  : t[state.result.action],
        ) +
        '</h2><dl class="stats">' +
        state.result.metrics
          .map(
            ([label, value]) =>
              "<div><dt>" +
              e(label) +
              '</dt><dd class="metric">' +
              e(
                typeof value === "boolean"
                  ? value
                    ? t.yes
                    : t.no
                  : typeof value === "number"
                    ? value.toLocaleString(locale)
                    : value,
              ) +
              "</dd></div>",
          )
          .join("") +
        '</dl><div class="actions"><button type="button" data-action="exportProduct">' +
        e(exp.export) +
        '</button></div><label for="result-search">' +
        e(exp.filter) +
        '</label><input id="result-search" type="search" maxlength="120">' +
        (state.result.tables.some((table) => table.rowFilters?.length)
          ? '<label for="result-facet">' +
            e(exp.facet) +
            '</label><select id="result-facet"><option value="">' +
            e(exp.all) +
            "</option>" +
            resultFilterValues
              .filter(
                (value) =>
                  state.kind === "product" &&
                  state.result.tables.some(
                    (table) =>
                      table.rowFilters?.includes(value) ||
                      table.rowPriorities?.includes(value),
                  ),
              )
              .map(
                (value) =>
                  '<option value="' +
                  e(value) +
                  '">' +
                  e(exp.facets[value]) +
                  "</option>",
              )
              .join("") +
            "</select>"
          : "") +
        '<p id="no-results" role="status" hidden>' +
        e(exp.empty) +
        "</p>" +
        (state.result.graph
          ? renderDependencyView(locale, state.result.graph, e)
          : "") +
        (state.result.catalogGraphs ?? [])
          .map(({ role, graph }) =>
            renderDependencyView(locale, graph, e, role),
          )
          .join("") +
        state.result.tables
          .map(
            (table) =>
              '<div class="result-table"><h3>' +
              e(table.title) +
              '</h3><div class="table" tabindex="0" role="region" aria-label="' +
              e(table.title) +
              '"><table><thead><tr>' +
              [
                ...table.columns,
                ...(table.sourceLinked && hasSources ? [ctl.openSource] : []),
                ...(table.historyLinked ? [historyCopy[locale].review] : []),
              ]
                .map((c) => '<th scope="col">' + e(c) + "</th>")
                .join("") +
              "</tr></thead><tbody>" +
              table.rows
                .map(
                  (row, i) =>
                    '<tr data-result-facet="' +
                    e(table.rowFilters?.[i] ?? "") +
                    '" data-result-priority="' +
                    e(table.rowPriorities?.[i] ?? "") +
                    '">' +
                    row
                      .map(
                        (v) =>
                          "<td>" +
                          e(
                            typeof v === "boolean"
                              ? v
                                ? t.yes
                                : t.no
                              : typeof v === "number"
                                ? v.toLocaleString(locale)
                                : v,
                          ) +
                          "</td>",
                      )
                      .join("") +
                    (table.sourceLinked && hasSources
                      ? "<td>" +
                        sourceButton(
                          table.sourceIndexes
                            ? (table.sourceIndexes[i] ?? -1)
                            : i,
                        ) +
                        "</td>"
                      : "") +
                    (table.historyLinked
                      ? "<td>" +
                        (["journal", "evidence"] as const)
                          .filter(
                            (kind) =>
                              state.kind === "product" &&
                              historyTarget(state.result, i, kind),
                          )
                          .map(
                            (kind) =>
                              '<button type="button" data-run-index="' +
                              i +
                              '" data-run-kind="' +
                              kind +
                              '">' +
                              e(historyCopy[locale][kind]) +
                              "</button>",
                          )
                          .join(" ") +
                        "</td>"
                      : "") +
                    "</tr>",
                )
                .join("") +
              "</tbody></table></div>" +
              (table.truncated
                ? "<p>" + e(tableCopy[locale].truncated) + "</p>"
                : "") +
              "</div>",
          )
          .join("") +
        "</section>"
      : "";
  const resultAction =
    state.kind === "product"
      ? state.result.action
      : state.kind === "metadata"
        ? state.metadata.kind
        : state.kind === "result"
          ? "configured"
          : undefined;
  const resultView =
    resultAction === "onboarding"
      ? "overview"
      : resultAction === "configureSource"
        ? "environments"
        : resultAction === "manageCredential" ||
            resultAction === "removeReviewArchive"
          ? "settings"
          : operationActions.some((a) => a === resultAction)
            ? actionView(resultAction as (typeof operationActions)[number])
            : "overview";
  // The host renders the webview. Bind saved row focus/filter to exact
  // result content, never to a row count that can collide across reviews.
  const resultKey =
    state.kind === "product" ||
    state.kind === "result" ||
    state.kind === "metadata"
      ? createHash("sha256").update(JSON.stringify(state)).digest("hex")
      : String(resultAction ?? "");
  const config =
    state.kind === "result" && state.configSha256
      ? "<p>" +
        e(t.configSummary) +
        ": <code>" +
        e(state.configSha256) +
        "</code></p>"
      : "";
  return (
    '<!doctype html><html lang="' +
    locale +
    '"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'nonce-" +
    nonce +
    "'; script-src 'nonce-" +
    nonce +
    "'; base-uri 'none'; form-action 'none'\">" +
    "<title>Persistivo — " +
    e(t.title) +
    '</title><style nonce="' +
    nonce +
    '">' +
    " *{box-sizing:border-box} body{margin:0;padding:clamp(12px,4vw,40px);font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background)} main{max-width:1100px;margin:auto;min-width:0} header{overflow-wrap:anywhere;border-bottom:1px solid var(--vscode-panel-border);padding-bottom:20px} h1{font-size:clamp(24px,4vw,32px);margin:10px 0} h2{font-size:18px} p{line-height:1.6} .mode{border-left:3px solid var(--vscode-focusBorder);padding-left:10px} section{margin-top:24px;padding:16px;border:1px solid var(--vscode-panel-border);border-radius:8px} button{min-height:36px;padding:8px 16px;max-width:100%;white-space:normal;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:1px solid transparent;border-radius:4px;cursor:pointer} button:hover{background:var(--vscode-button-hoverBackground)} button[data-action=cancelOperation]{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)} button:disabled{opacity:.65;cursor:default} :focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:3px} .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:12px} .stats div{border:1px solid var(--vscode-panel-border);padding:12px;border-radius:8px} dd{margin:6px 0;font-size:24px} .actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px} nav{display:flex;flex-wrap:wrap;gap:8px;margin:20px 0} nav button{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border:1px solid var(--vscode-panel-border)} nav button:hover{background:var(--vscode-button-secondaryHoverBackground)} nav button[aria-pressed=true]{background:var(--vscode-button-background);color:var(--vscode-button-foreground);outline:2px solid var(--vscode-focusBorder)} .view-intro{border:0;padding:0;margin-top:16px}.view-intro h2{margin:0 0 6px}.view-intro p{margin:0} .view-intro:has(>div:not([hidden])){min-height:48px} input[type=search]{display:block;width:100%;max-width:420px;margin:8px 0;padding:8px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,var(--vscode-panel-border))} [hidden]{display:none!important} .workbench{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px;margin-top:20px}.operation-group,.settings-group{margin:0;min-width:0}.operation-group h2,.settings-group h2{margin-top:0} @media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}} .approval-review{margin:12px 0;border-left:3px solid var(--vscode-focusBorder)} .approval-review dd{font-size:14px;overflow-wrap:anywhere} .metric{font-size:16px;overflow-wrap:anywhere} .table{overflow:auto} .dependency-graph{width:100%;min-width:320px;max-height:720px;color:var(--vscode-foreground)} .dependency-graph text{fill:var(--vscode-foreground);font-size:13px} .graph-node{fill:var(--vscode-editor-background);stroke:var(--vscode-focusBorder);stroke-width:2} .graph-edge{stroke:var(--vscode-foreground);stroke-width:1.5;fill:none} .graph-unresolved{stroke-dasharray:5 3} table{width:100%;border-collapse:collapse;text-align:left} th,td{padding:8px;border-bottom:1px solid var(--vscode-panel-border);overflow-wrap:anywhere} code{font-family:var(--vscode-editor-font-family);overflow-wrap:anywhere}" +
    panelBrandStyles +
    '</style></head><body class="persistivo-app"><main data-operation-busy="' +
    (state.kind === "busy" ? "true" : "false") +
    '" data-initial-filter="' +
    e(context.navigation?.filter ?? "overview") +
    '" data-initial-search="' +
    e(context.navigation?.search ?? "") +
    '" data-result-key="' +
    e((context.reviewScope ?? "unscoped") + ":" + resultKey) +
    '"><header><strong class="brand-name">' +
    panelBrandMark +
    "Persistivo</strong><h1>" +
    e(t.title) +
    "</h1><p>" +
    e(t.tagline) +
    '</p><p class="mode">' +
    e(t.offline) +
    "</p><p>" +
    e(nav.project) +
    ": " +
    e(context.project ?? nav.unselected) +
    "</p>" +
    projectContext +
    controls +
    '</header><section id="operation-status" tabindex="-1" aria-live="polite"><h2>' +
    e(status) +
    "</h2><p>" +
    e(t.unknown) +
    '</p><div class="actions">' +
    button("analyze", report ? t.retry : t.analyze, "analyze") +
    "</div>" +
    phaseInfo +
    approvalInfo +
    cancellationInfo +
    config +
    "</section>" +
    navigation +
    viewIntro +
    '<div class="workbench">' +
    operations +
    sourceControls +
    settingsControls +
    '</div><div id="review-output" data-result-view="' +
    resultView +
    '">' +
    stats +
    table +
    detail +
    metadataSection +
    resultSection +
    previews +
    "</div>" +
    '</main><script nonce="' +
    nonce +
    '">' +
    panelClient(nonce) +
    "</script></body></html>"
  );
}
