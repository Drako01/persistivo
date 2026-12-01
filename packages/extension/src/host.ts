import { randomBytes } from "node:crypto";
import type * as VSCode from "vscode";
import { discover } from "../../adapters/src/discovery.js";
import { messages, resolveLocale } from "../../ui/src/i18n.js";
import { acceptsAnalyze, render, type State } from "../../ui/src/panel.js";

export function activate(vscode: typeof VSCode, context: VSCode.ExtensionContext): void {
  let panel: VSCode.WebviewPanel | undefined;
  let generation = 0;
  let nonce = "";
  let busy = false;
  let state: State = { kind: "idle" };
  let project: string | undefined;
  const localFolders = () => (vscode.workspace.workspaceFolders ?? []).filter((folder) => folder.uri.scheme === "file");
  const locale = () => resolveLocale(vscode.workspace.getConfiguration("persistivo").get<string>("language", "auto"), vscode.env.language);
  const resting = (): State => !vscode.workspace.isTrusted ? { kind: "blocked" } :
    localFolders().length === 0 ? { kind: "noFolder" } : { kind: "idle" };
  const draw = () => {
    if (!panel) return;
    nonce = randomBytes(16).toString("hex");
    panel.title = "Persistivo — " + messages(locale()).title;
    panel.webview.html = render(locale(), state, nonce);
  };
  const invalidate = () => {
    generation++;
    project = undefined;
    state = resting();
    draw();
  };
  const analyze = async () => {
    if (busy || !panel || !vscode.workspace.isTrusted) return;
    busy = true;
    const active = ++generation;
    const owner = panel;
    const t = messages(locale());
    const valid = () => generation === active && panel === owner && vscode.workspace.isTrusted;
    try {
      const folders = localFolders();
      if (folders.length === 0) { state = { kind: "noFolder" }; return; }
      const picked = folders.length === 1 ? folders[0] : await vscode.window.showQuickPick(
        folders.map((folder) => ({ label: folder.name, description: folder.uri.fsPath, folder })),
        { placeHolder: t.select }
      ).then((item) => item?.folder);
      if (!picked || !valid()) return;
      const directory = await vscode.window.showInputBox({ prompt: t.directory, value: "migrations" });
      if (!directory || !valid()) return;
      const version = await vscode.window.showInputBox({ prompt: t.version, value: "16" });
      if (!version || !valid()) return;
      project = picked.uri.toString();
      state = { kind: "busy" };
      draw();
      const report = await discover(picked.uri.fsPath, directory, version);
      if (valid() && project === picked.uri.toString() && localFolders().some((folder) => folder.uri.toString() === project)) {
        state = { kind: "result", report };
      }
    } catch {
      if (valid()) state = { kind: "failed" };
    } finally {
      busy = false;
      if (valid()) draw();
    }
  };
  const show = () => {
    if (panel) { panel.reveal(vscode.ViewColumn.One); return; }
    state = resting();
    const opened = vscode.window.createWebviewPanel("persistivo.controlCenter", "Persistivo", vscode.ViewColumn.One, {
      enableScripts: true, localResourceRoots: [],
    });
    panel = opened;
    const messages = opened.webview.onDidReceiveMessage((message: unknown) => {
      if (opened === panel && acceptsAnalyze(message, nonce)) void analyze();
    });
    opened.onDidDispose(() => {
      messages.dispose();
      if (panel === opened) { panel = undefined; generation++; project = undefined; }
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
    launcher.onDidChangeVisibility(({ visible }) => { if (visible) show(); }),
    vscode.workspace.onDidChangeWorkspaceFolders(invalidate),
    vscode.workspace.onDidGrantWorkspaceTrust(invalidate),
    vscode.workspace.onDidChangeConfiguration((event) => { if (event.affectsConfiguration("persistivo.language")) draw(); }),
    { dispose: () => panel?.dispose() },
  );
  // Activation via an already-visible launcher must also handle the first click.
  if (launcher.visible) show();
}
