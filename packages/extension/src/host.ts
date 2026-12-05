import { configureSource } from "./source-profile-settings.js";
import { sourceProfileCopy } from "../../ui/src/source-profile-copy.js";
import {
  projectApproval,
  type ApprovalView,
} from "../../ui/src/approval-review.js";
import { ViewResults, reviewView } from "./view-results.js";
import { analyzeFramework } from "../../adapters/src/framework-analysis.js";
import {
  historyTarget,
  parseHistoryMessage,
} from "../../ui/src/history-controls.js";
import { runtimeHistory } from "../../adapters/src/runtime-evidence-store.js";
import { manageSourceCredential } from "./credential-settings.js";
import { credentialCopy } from "../../ui/src/credential-copy.js";
import {
  postgresCatalogView,
  postgresDriftView,
  postgresCaptureView,
} from "../../adapters/src/postgres-catalog-view.js";
import {
  inspectSelectedProject,
  type ProjectSelection,
} from "../../adapters/src/selected-project.js";
import { reviewSelectedProject } from "../../adapters/src/selected-project-review.js";
import { rootGuard } from "../../adapters/src/runtime-journal-store.js";
import {
  relationalFailure,
  type RelationalFailure,
} from "../../core/src/relational-failure.js";
import {
  exportCopy,
  exportProductResult,
  metadataSummary,
} from "../../ui/src/result-export.js";
import {
  findingTargets,
  readFindingSource,
  type FindingTarget,
} from "../../adapters/src/finding-source.js";
import {
  parseProductControl,
  parseFindingMessage,
  parseNavigationMessage,
  type NavigationState,
  normalizePhase,
  parseRuntimeProgress,
  controlCopy,
  type ProductControl,
  type OperationPhase,
} from "../../ui/src/product-controls.js";
import {
  setLanguagePreference,
  reviewAndRemoveArchive,
} from "./product-settings.js";
import { projectProductResult } from "../../ui/src/product-result.js";
import { onboard, chooseOnboardingWorkflow } from "./onboarding.js";
import { onboardDemo } from "./onboarding-demo.js";
import { relationalCommand } from "./relational-command.js";
import { postgresWorkspaceCommand } from "./postgres-workspace-command.js";
import { postgresSourceCommand } from "./postgres-source-command.js";
import { prepareReleaseDossier } from "../../adapters/src/release-dossier.js";
import { generateNativeManifest } from "../../adapters/src/native-framework-analysis.js";
import { randomBytes, createHash } from "node:crypto";
import type * as VSCode from "vscode";
import { messages, resolveLocale } from "../../ui/src/i18n.js";
import { render, type State } from "../../ui/src/panel.js";
import {
  parseAction,
  isPreview,
  isPostgresAction,
  isRelationalAction,
  type Action,
} from "../../ui/src/actions.js";
import { Session } from "./session.js";
import { collectRequest, runWorkflow, type Request } from "./workflows.js";
import { previewEvidence } from "./preview.js";
import { projectPath } from "./project-path.js";

export function activate(
  vscode: typeof VSCode,
  context: VSCode.ExtensionContext,
): void {
  let panel: VSCode.WebviewPanel | undefined;
  let nonce = "";
  let selectedRoot: string | undefined;
  let selection: ProjectSelection | undefined;
  let navigation: NavigationState = { filter: "overview", search: "" };
  let cancelled = false;
  let inFlight = false;
  let phase: OperationPhase = "preparing";
  let operation: Action | ProductControl | undefined;
  let cancelledNotice = false;
  let observed: ReturnType<typeof parseRuntimeProgress>;
  let pendingApproval: ApprovalView | undefined;
  let sources: readonly (FindingTarget | null)[] = [];
  let sourceRoot: string | undefined;
  const resetSources = () => {
    sources = [];
    sourceRoot = undefined;
  };
  const rememberSources = (value: unknown, root: string) => {
    sources = findingTargets(value);
    sourceRoot = root;
  };
  let lastProgressDraw = 0;
  let state: State = { kind: "idle" };
  const session = new Session();
  const reviewSession = randomBytes(16).toString("hex");
  const reviewCache = new ViewResults();
  const selectionBinding = (value: ProjectSelection) =>
    value.status === "configured"
      ? value.file + ":" + value.sha256
      : value.status;
  const localFolders = () =>
    (vscode.workspace.workspaceFolders ?? []).filter(
      (f) => f.uri.scheme === "file",
    );
  const locale = () =>
    resolveLocale(
      vscode.workspace
        .getConfiguration("persistivo")
        .get<string>("language", "auto"),
      vscode.env.language,
    );
  const resting = (): State =>
    !vscode.workspace.isTrusted
      ? { kind: "blocked" }
      : !localFolders().length
        ? { kind: "noFolder" }
        : { kind: "idle" };
  const draw = (preserveNonce = false) => {
    if (!panel) return;
    if (!preserveNonce || !nonce) nonce = randomBytes(16).toString("hex");
    panel.title = "Persistivo — " + messages(locale()).title;
    panel.webview.html = render(locale(), state, nonce, {
      reviewScope:
        selectedRoot && selection
          ? createHash("sha256")
              .update(reviewSession)
              .update(
                JSON.stringify([selectedRoot, selectionBinding(selection)]),
              )
              .digest("hex")
          : undefined,
      project: localFolders().find((f) => f.uri.toString() === selectedRoot)
        ?.name,
      cancelling: cancelled,
      phase,
      operation:
        operation && Object.hasOwn(messages(locale()), operation)
          ? messages(locale())[operation as Action]
          : undefined,
      cancelled: cancelledNotice,
      observed,
      pendingApproval,
      navigation,
      selection,
      operationId: operation,
      sources: sources.map(Boolean),
    });
  };
  const invalidate = () => {
    session.invalidate();
    reviewCache.clear();
    resetSources();
    selectedRoot = undefined;
    selection = undefined;
    cancelled = inFlight;
    state = inFlight ? { kind: "busy" } : resting();
    draw();
  };
  const invalidateEditedReview = (document: VSCode.TextDocument) => {
    if (
      !selectedRoot ||
      document.uri.scheme !== "file" ||
      !/\.(sql|json)$/i.test(document.uri.fsPath) ||
      vscode.workspace.getWorkspaceFolder(document.uri)?.uri.toString() !==
        selectedRoot
    )
      return;
    session.invalidate();
    reviewCache.clear();
    resetSources();
    selection = undefined;
    cancelled = inFlight;
    state = inFlight ? { kind: "busy" } : { kind: "changed" };
    draw();
  };
  const run = async (
    action: Action | Exclude<ProductControl, "cancelOperation">,
    selectedRun?: string,
  ) => {
    if (!panel || !vscode.workspace.isTrusted || inFlight) return;
    const owner = panel;
    const prior = state;
    const rootBefore = session.project();
    if (
      action !== "onboarding" &&
      action !== "selectProject" &&
      action !== "languagePreference" &&
      action !== "removeReviewArchive" &&
      action !== "exportProduct" &&
      action !== "analyzeSelected" &&
      action !== "manageCredential" &&
      action !== "configureSource" &&
      isPreview(action) &&
      (prior.kind !== "result" ||
        !rootBefore ||
        !localFolders().some((f) => f.uri.toString() === rootBefore))
    )
      return;
    if (
      action === "exportProduct" &&
      ((prior.kind !== "product" && prior.kind !== "metadata") ||
        !selectedRoot ||
        !localFolders().some((f) => f.uri.toString() === selectedRoot))
    )
      return;
    const ticket = session.begin();
    if (!ticket) return;
    inFlight = true;
    cancelled = false;
    cancelledNotice = false;
    phase = "preparing";
    operation = action;
    observed = undefined;
    pendingApproval = undefined;
    lastProgressDraw = 0;
    const scopeCurrent = () =>
      session.isCurrent(ticket) &&
      panel === owner &&
      vscode.workspace.isTrusted;
    const valid = () => scopeCurrent() && !cancelled;
    const progress = (value: unknown) => {
      if (!scopeCurrent()) return;
      const event = parseRuntimeProgress(value),
        approval = projectApproval(value);
      if (cancelled && !event) return;
      if (approval) pendingApproval = approval;
      else if (value === "running" || event) pendingApproval = undefined;
      const next = approval?.phase ?? event?.phase ?? normalizePhase(value),
        changed = phase !== next;
      phase = next;
      if (event) observed = event;
      const now = Date.now();
      if (changed || approval || !event || now - lastProgressDraw >= 200) {
        lastProgressDraw = now;
        draw(true);
      }
    };
    state = { kind: "busy" };
    draw();
    try {
      if (action === "exportProduct") {
        const summary =
          prior.kind === "product"
            ? prior.result
            : prior.kind === "metadata"
              ? metadataSummary(prior.metadata, locale())
              : undefined;
        if (!summary) {
          state = prior;
          return;
        }
        const root = selectedRoot,
          format = await vscode.window.showQuickPick(
            ["json", "markdown", "junit"],
            { placeHolder: exportCopy[locale()].format, ignoreFocusOut: true },
          );
        if (
          (format !== "json" && format !== "markdown" && format !== "junit") ||
          !valid() ||
          selectedRoot !== root
        ) {
          if (valid() && selectedRoot === root) state = prior;
          return;
        }
        const doc = await vscode.workspace.openTextDocument(
          exportProductResult(summary, locale(), format),
        );
        if (!valid() || selectedRoot !== root) return;
        await vscode.window.showTextDocument(doc, {
          viewColumn: vscode.ViewColumn.Beside,
          preview: true,
        });
        if (valid()) state = prior;
        return;
      }
      if (action === "languagePreference") {
        await setLanguagePreference(vscode, locale(), valid);
        if (valid()) state = prior;
        return;
      }
      if (
        action !== "onboarding" &&
        action !== "selectProject" &&
        action !== "removeReviewArchive" &&
        action !== "analyzeSelected" &&
        action !== "manageCredential" &&
        action !== "configureSource" &&
        isPreview(action)
      ) {
        if (prior.kind !== "result") return;
        const doc = await vscode.workspace.openTextDocument(
          previewEvidence(action, prior.report),
        );
        if (
          valid() &&
          localFolders().some((f) => f.uri.toString() === rootBefore)
        ) {
          await vscode.window.showTextDocument(doc, {
            viewColumn: vscode.ViewColumn.Beside,
            preview: true,
          });
          if (valid()) state = prior;
        }
        return;
      }
      const folders = localFolders();
      if (!folders.length) {
        state = { kind: "noFolder" };
        return;
      }
      const t = messages(locale());
      const remembered =
        action === "selectProject"
          ? undefined
          : folders.find((f) => f.uri.toString() === selectedRoot);
      const picked =
        remembered ??
        (folders.length === 1
          ? folders[0]
          : await vscode.window
              .showQuickPick(
                folders.map((folder) => ({
                  label: folder.name,
                  description: folder.uri.fsPath,
                  folder,
                })),
                { placeHolder: t.select },
              )
              .then((item) => item?.folder));
      if (!picked || !valid()) return;
      const root = picked.uri.toString();
      const projectValid = () =>
        valid() && localFolders().some((f) => f.uri.toString() === root);
      if (!projectValid() || !session.bind(ticket, root)) return;
      selectedRoot = root;
      const filesystemRoot = projectPath(picked.uri);
      resetSources();
      selection = undefined;
      const binding = await rootGuard(filesystemRoot);
      const inspected = await inspectSelectedProject(filesystemRoot, binding);
      if (!projectValid()) return;
      selection = inspected;
      reviewCache.bind(root, selectionBinding(inspected));
      if (action === "selectProject") {
        state = resting();
        return;
      }
      if (action === "analyzeSelected") {
        if (selection.status !== "configured") {
          state = { kind: "failed", reason: "BLOCKED" };
          return;
        }
        let targets: readonly (FindingTarget | null)[] | undefined;
        const expected = selection.sha256,
          result = await reviewSelectedProject(
            filesystemRoot,
            expected,
            (value) => {
              targets = value;
            },
            binding,
          );
        if (!projectValid()) return;
        const latest = await inspectSelectedProject(filesystemRoot, binding);
        if (!projectValid()) return;
        if (
          result.configSha256 !== expected ||
          latest.status !== "configured" ||
          latest.sha256 !== expected
        ) {
          selection = latest;
          reviewCache.clear();
          state = { kind: "changed" };
          return;
        }
        if (targets) {
          sources = targets;
          sourceRoot = root;
        }
        state = {
          kind: "product",
          result: projectProductResult(locale(), result.action, result.report),
        };
        return {
          kind: "offline-project-review" as const,
          engine: result.engine,
          version: result.version,
          migrations:
            result.action === "engineProject"
              ? result.report.report.migrations.length
              : 0,
          findings:
            result.action === "engineProject"
              ? result.report.report.totalFindings
              : 0,
          release: "INCONCLUSIVE" as const,
          executable: false as const,
        };
      }
      const workflow =
        action === "onboarding"
          ? await chooseOnboardingWorkflow(vscode, locale(), projectValid)
          : undefined;
      if (action === "onboarding" && (!workflow || !projectValid())) return;
      if (workflow === "configureSource" || workflow === "manageCredential")
        action = workflow;
      if (action === "configureSource") {
        const result = await configureSource(
          vscode,
          locale(),
          filesystemRoot,
          projectValid,
        );
        if (result && projectValid()) {
          const t = sourceProfileCopy[locale()];
          state = {
            kind: "product",
            result: {
              locale: locale(),
              action: "configureSource",
              tables: [],
              metrics: [
                [t.digest, result.digest],
                [result.created ? t.created : t.review, true],
                [t.notice, true],
              ],
            },
          };
        }
        return;
      }
      if (action === "manageCredential") {
        const result = await manageSourceCredential(
          vscode,
          context,
          locale(),
          filesystemRoot,
          projectValid,
        );
        if (result && projectValid()) {
          const t = credentialCopy[locale()];
          state = {
            kind: "product",
            result: {
              locale: locale(),
              action: "manageCredential",
              tables: [],
              metrics: [
                [t.existing, result.existing],
                [result.stored ? t.stored : t.removed, true],
              ],
            },
          };
        }
        return;
      }
      if (action === "removeReviewArchive") {
        const result = await reviewAndRemoveArchive(
          vscode,
          locale(),
          filesystemRoot,
          projectValid,
          () => progress("cleanup"),
        );
        if (result && projectValid())
          state = {
            kind: "product",
            result: {
              locale: locale(),
              action: "removeReviewArchive",
              tables: [],
              metrics: [
                [controlCopy[locale()].removed, result.deleted],
                [controlCopy[locale()].preserved, result.originalPreserved],
              ],
            },
          };
        return;
      }
      if (action === "onboarding") {
        if (
          !workflow ||
          workflow === "configureSource" ||
          workflow === "manageCredential" ||
          !projectValid()
        )
          return;
        if (workflow === "demo") {
          const result = await onboardDemo(
            vscode,
            locale(),
            filesystemRoot,
            projectValid,
          );
          if (result && projectValid())
            state = {
              kind: "product",
              result: projectProductResult(locale(), action, result),
            };
          return;
        }
        if (workflow !== "database") {
          await relationalCommand(
            vscode,
            locale(),
            workflow,
            filesystemRoot,
            projectValid,
            context,
            (value, targets) => {
              if (!projectValid()) return;
              if (targets) {
                sources = targets;
                sourceRoot = root;
              } else rememberSources(value, root);
              state = {
                kind: "product",
                result: projectProductResult(locale(), workflow, value),
              };
            },
            progress,
            (reason) => {
              if (projectValid()) state = { kind: "failed", reason };
            },
            selectedRun,
          );
          return;
        }
        const result = await onboard(
          vscode,
          locale(),
          filesystemRoot,
          projectValid,
        );
        if (result && projectValid()) {
          const latest = await inspectSelectedProject(filesystemRoot);
          if (projectValid()) {
            selection = latest;
            reviewCache.bind(root, selectionBinding(latest));
            rememberSources(result, root);
            state = {
              kind: "product",
              result: projectProductResult(locale(), action, result),
            };
          }
        }
        return;
      }
      const resultAction = action;
      const publish = (
        value: unknown,
        targets?: readonly (FindingTarget | null)[],
      ) => {
        if (
          scopeCurrent() &&
          localFolders().some((f) => f.uri.toString() === root)
        ) {
          if (targets) {
            sources = targets;
            sourceRoot = root;
          } else rememberSources(value, root);
          state = {
            kind: "product",
            result: projectProductResult(locale(), resultAction, value),
          };
        }
      };
      const fail = (reason: RelationalFailure) => {
        if (projectValid()) state = { kind: "failed", reason };
      };
      if (isRelationalAction(action)) {
        await relationalCommand(
          vscode,
          locale(),
          action,
          filesystemRoot,
          projectValid,
          context,
          publish,
          progress,
          fail,
          selectedRun,
        );
        return;
      }
      if (isPostgresAction(action)) {
        if (action === "sourceCapture")
          await postgresSourceCommand(
            vscode,
            context,
            locale(),
            picked,
            projectValid,
            publish,
            progress,
            fail,
          );
        else
          await postgresWorkspaceCommand(
            vscode,
            locale(),
            action,
            filesystemRoot,
            projectValid,
            publish,
            progress,
            fail,
          );
        return;
      }
      const request: Request | undefined =
        selectedRun &&
        (action === "runtimeJournal" || action === "runtimeEvidence")
          ? { action, runId: selectedRun }
          : await collectRequest(
              action,
              (key, initial) =>
                vscode.window.showInputBox({ prompt: t[key], value: initial }),
              projectValid,
            );
      if (!request || !projectValid()) return;
      if (request.action === "runtimeHistory") {
        const result = await runtimeHistory(filesystemRoot);
        if (projectValid())
          state = {
            kind: "product",
            result: projectProductResult(locale(), request.action, result),
          };
        return;
      }
      if (
        request.action === "capture" ||
        request.action === "frameworkAnalyze"
      ) {
        let targets: readonly (FindingTarget | null)[] | undefined;
        const value =
          request.action === "capture"
            ? await postgresCaptureView(filesystemRoot, request.file)
            : await analyzeFramework(filesystemRoot, request.file, (result) => {
                targets = result;
              });
        if (projectValid()) {
          if (targets) {
            sources = targets;
            sourceRoot = root;
          }
          state = {
            kind: "product",
            result: projectProductResult(locale(), request.action, value),
          };
        }
        return;
      }
      if (request.action === "catalog" || request.action === "compare") {
        let targets: readonly FindingTarget[] | undefined;
        const value =
          request.action === "catalog"
            ? await postgresCatalogView(filesystemRoot, request.file)
            : await postgresDriftView(
                filesystemRoot,
                request.before,
                request.after,
                (value) => {
                  targets = value;
                },
              );
        if (projectValid()) {
          if (targets) {
            sources = targets;
            sourceRoot = root;
          }
          state = {
            kind: "product",
            result: projectProductResult(locale(), request.action, value),
          };
        }
        return;
      }
      if (request.action === "releasePrepare") {
        const dossier = await prepareReleaseDossier(
          filesystemRoot,
          request.file,
        );
        if (!projectValid()) return;
        const doc = await vscode.workspace.openTextDocument({
          language: "json",
          content: JSON.stringify(dossier, null, 2) + "\n",
        });
        if (!projectValid()) return;
        await vscode.window.showTextDocument(doc, {
          viewColumn: vscode.ViewColumn.Beside,
          preview: true,
        });
        if (projectValid())
          state = {
            kind: "metadata",
            metadata: {
              kind: "releasePrepare",
              data: {
                offlineReportSha256: dossier.offlineReportSha256,
                configSha256: dossier.project.sha256,
              },
            },
          };
        return;
      }
      if (request.action === "nativeManifest") {
        const manifest = await generateNativeManifest(
          filesystemRoot,
          request.file,
        );
        if (!projectValid()) return;
        const doc = await vscode.workspace.openTextDocument({
          language: "json",
          content: JSON.stringify(manifest, null, 2) + "\n",
        });
        if (!projectValid()) return;
        await vscode.window.showTextDocument(doc, {
          viewColumn: vscode.ViewColumn.Beside,
          preview: true,
        });
        if (projectValid())
          state = {
            kind: "metadata",
            metadata: {
              kind: "nativeManifest",
              data: { files: manifest.entries.length },
            },
          };
        return;
      }
      const result = await runWorkflow(filesystemRoot, request);
      if (projectValid()) {
        if (
          result.kind === "metadata" &&
          [
            "integrity",
            "recovery",
            "baseline",
            "ledger",
            "runtimeEvidence",
            "runtimeCompare",
            "runtimeJournal",
            "independentReview",
            "typedReview",
            "statementReview",
            "boundStatementReview",
          ].includes(result.metadata.kind)
        )
          state = {
            kind: "product",
            result: projectProductResult(
              locale(),
              result.metadata.kind,
              result.metadata.data,
            ),
            metadata: result.metadata,
          };
        else {
          state = result;
          if (result.kind === "result") rememberSources(result.report, root);
        }
      }
    } catch (error) {
      if (valid()) state = { kind: "failed", reason: relationalFailure(error) };
    } finally {
      const current = session.finish(ticket);
      inFlight = false;
      if (current && panel === owner && !cancelled && selectedRoot) {
        const view = reviewView(state);
        if (
          view &&
          action !== "exportProduct" &&
          action !== "languagePreference" &&
          !action.startsWith("preview")
        ) {
          reviewCache.remember(selectedRoot, state, sources);
          navigation = {
            filter: action === "manageCredential" ? "settings" : view,
            search: "",
          };
        }
      }
      if (!current || panel !== owner || state.kind === "busy")
        state = resting();
      cancelledNotice = cancelled && current && panel === owner;
      cancelled = false;
      operation = undefined;
      observed = undefined;
      pendingApproval = undefined;
      draw();
    }
  };
  const openFinding = async (index: number) => {
    const target = sources[index],
      folder = localFolders().find((f) => f.uri.toString() === sourceRoot);
    if (
      !panel ||
      !target ||
      !folder ||
      sourceRoot !== selectedRoot ||
      !vscode.workspace.isTrusted ||
      inFlight
    )
      return;
    const ticket = session.begin();
    if (!ticket || !session.bind(ticket, folder.uri.toString())) return;
    const owner = panel,
      prior = state,
      root = folder.uri.toString();
    inFlight = true;
    cancelled = false;
    cancelledNotice = false;
    phase = "preparing";
    operation = undefined;
    observed = undefined;
    state = { kind: "busy" };
    draw();
    const valid = () =>
      session.isCurrent(ticket) &&
      panel === owner &&
      vscode.workspace.isTrusted &&
      !cancelled &&
      localFolders().some((f) => f.uri.toString() === root);
    try {
      const checked = await readFindingSource(projectPath(folder.uri), target);
      if (!valid()) return;
      const doc = await vscode.workspace.openTextDocument(
        vscode.Uri.file(checked.path),
      );
      const normalize = (text: string) =>
        text.replace(/^\uFEFF/, "").replace(/\r\n|\r/g, "\n");
      if (!valid()) return;
      if (
        doc.isDirty ||
        normalize(doc.getText()) !== normalize(checked.text) ||
        checked.line > doc.lineCount
      )
        throw Error("FINDING_SOURCE_CHANGED");
      const line = checked.line - 1,
        column = Math.max(
          0,
          checked.column -
            1 -
            (line === 0 && checked.text.startsWith("\uFEFF") ? 1 : 0),
        );
      if (column > doc.lineAt(line).text.length)
        throw Error("FINDING_LOCATION_CHANGED");
      if (!valid()) return;
      await vscode.window.showTextDocument(doc, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: true,
        selection: new vscode.Range(line, column, line, column),
      });
      if (valid()) state = prior;
    } catch {
      if (valid()) {
        reviewCache.clear();
        resetSources();
        state = { kind: "changed" };
      }
    } finally {
      const current = session.finish(ticket);
      inFlight = false;
      if (!current || panel !== owner) state = resting();
      else if (state.kind === "busy") state = prior;
      cancelledNotice = cancelled && current && panel === owner;
      cancelled = false;
      draw();
    }
  };
  const show = () => {
    if (panel) {
      panel.reveal(vscode.ViewColumn.One);
      return;
    }
    state = inFlight ? { kind: "busy" } : resting();
    const opened = vscode.window.createWebviewPanel(
      "persistivo.controlCenter",
      "Persistivo",
      vscode.ViewColumn.One,
      { enableScripts: true, localResourceRoots: [] },
    );
    panel = opened;
    const listener = opened.webview.onDidReceiveMessage((message: unknown) => {
      if (opened !== panel) return;
      const remembered = parseNavigationMessage(message, nonce);
      if (remembered) {
        const changed = remembered.filter !== navigation.filter;
        navigation = remembered;
        if (changed && !inFlight && vscode.workspace.isTrusted) {
          const cached = reviewCache.get(selectedRoot, navigation.filter);
          if (cached) {
            state = cached.state;
            sources = cached.sources;
            sourceRoot = selectedRoot;
          } else {
            state = resting();
            resetSources();
          }
          draw();
        }
        return;
      }
      const history = parseHistoryMessage(message, nonce);
      if (history) {
        if (state.kind === "product" && selectedRoot && !inFlight) {
          const target = historyTarget(
            state.result,
            history.index,
            history.kind,
          );
          if (target) return run(target.action, target.runId);
        }
        return;
      }
      const index = parseFindingMessage(message, nonce);
      if (index !== undefined) return openFinding(index);
      const control = parseProductControl(message, nonce);
      if (control === "cancelOperation") {
        if (inFlight && state.kind === "busy") {
          cancelled = true;
          draw();
        }
        return;
      }
      if (control) return run(control);
      const action = parseAction(message, nonce);
      if (action) return run(action);
    });
    opened.onDidDispose(() => {
      listener.dispose();
      if (panel === opened) {
        panel = undefined;
        session.invalidate();
        reviewCache.clear();
        resetSources();
        cancelled = inFlight;
        state = inFlight ? { kind: "busy" } : resting();
      }
    });
    draw();
  };
  const launcher = vscode.window.createTreeView("persistivo.launcher", {
    treeDataProvider: {
      getTreeItem: (item: VSCode.TreeItem) => item,
      getChildren: () => [],
    },
    showCollapseAll: false,
  });
  context.subscriptions.push(
    launcher,
    vscode.commands.registerCommand("persistivo.openControlCenter", show),
    vscode.commands.registerCommand("persistivo.capturePostgresSource", () => {
      show();
      return run("sourceCapture");
    }),
    vscode.commands.registerCommand("persistivo.analyzeSelectedProject", () => {
      show();
      return run("analyzeSelected");
    }),
    launcher.onDidChangeVisibility(({ visible }) => {
      if (visible) show();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(invalidate),
    vscode.workspace.onDidGrantWorkspaceTrust(invalidate),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("persistivo.language")) draw();
    }),
    { dispose: () => panel?.dispose() },
  );
  if (vscode.workspace.onDidChangeTextDocument)
    context.subscriptions.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.contentChanges.length && event.document.isDirty)
          invalidateEditedReview(event.document);
      }),
    );
  if (vscode.workspace.onDidSaveTextDocument)
    context.subscriptions.push(
      vscode.workspace.onDidSaveTextDocument(invalidateEditedReview),
    );
  if (launcher.visible) show();
}
