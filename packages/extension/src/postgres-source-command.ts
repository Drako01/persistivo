import { projectPostgresCatalog } from "../../adapters/src/postgres-catalog-view.js";
import { importCatalogCapture } from "../../core/src/catalog-capture.js";
import {
  relationalFailure,
  type RelationalFailure,
} from "../../core/src/relational-failure.js";
import type * as VSCode from "vscode";
import { resolveOperationalEngine } from "../../adapters/src/engine-operational-adapter.js";
import { projectPath } from "./project-path.js";
const copy = {
  en: {
    profile:
      "Metadata source profile (JSON leaf in the selected trusted workspace)",
    client: "Absolute path to trusted PostgreSQL psql executable",
    folder: "Select workspace",
    dns: "Approve DNS lookup for this exact endpoint?",
    connect:
      "Approve TLS-verified metadata-only connection? No business rows or source writes.",
    approve: "Type the displayed SHA-256 to approve",
    password: "PostgreSQL metadata-only role password",
    saved: "Stored credential",
    use: "Use stored credential",
    replace: "Replace credential",
    forget: "Forget credential",
    store: "Store credential in VS Code SecretStorage?",
    yes: "Store",
    preview:
      "Open raw catalog metadata in an untitled local editor? Names may be sensitive.",
    open: "Open local preview",
    blocked:
      "Metadata capture blocked or cancelled. Verify endpoint, client/CA digests, permissions and TLS.",
    complete:
      "Metadata capture complete. Production qualification remains pending.",
  },
  "es-AR": {
    profile:
      "Perfil de fuente metadata-only (JSON directo del workspace confiable)",
    client: "Ruta absoluta al ejecutable psql confiable",
    folder: "Seleccionar workspace",
    dns: "¿Aprobar resolución DNS de este endpoint exacto?",
    connect:
      "¿Aprobar conexión TLS verificada de solo metadatos? Sin filas de negocio ni escrituras.",
    approve: "Escribí el SHA-256 mostrado para aprobar",
    password: "Contraseña del rol PostgreSQL de solo metadatos",
    saved: "Credencial guardada",
    use: "Usar credencial guardada",
    replace: "Reemplazar credencial",
    forget: "Olvidar credencial",
    store: "¿Guardar credencial en SecretStorage de VS Code?",
    yes: "Guardar",
    preview:
      "¿Abrir metadatos del catálogo en un editor local sin guardar? Los nombres pueden ser sensibles.",
    open: "Abrir vista local",
    blocked:
      "Captura bloqueada o cancelada. Verificá endpoint, hashes del cliente y CA, permisos y TLS.",
    complete:
      "Captura de metadatos completada. Cualificación productiva pendiente.",
  },
  "pt-BR": {
    profile:
      "Perfil da fonte de metadados (JSON direto no workspace confiável)",
    client: "Caminho absoluto do executável psql confiável",
    folder: "Selecionar workspace",
    dns: "Autorizar resolução DNS deste endpoint exato?",
    connect:
      "Autorizar conexão TLS verificada somente para metadados? Sem linhas de negócio ou gravações.",
    approve: "Digite o SHA-256 exibido para autorizar",
    password: "Senha da função PostgreSQL somente de metadados",
    saved: "Credencial armazenada",
    use: "Usar credencial armazenada",
    replace: "Substituir credencial",
    forget: "Esquecer credencial",
    store: "Armazenar credencial no SecretStorage do VS Code?",
    yes: "Armazenar",
    preview:
      "Abrir metadados do catálogo em editor local sem salvar? Os nomes podem ser sensíveis.",
    open: "Abrir visualização local",
    blocked:
      "Captura bloqueada ou cancelada. Verifique endpoint, hashes do cliente e CA, permissões e TLS.",
    complete:
      "Captura de metadados concluída. Qualificação produtiva pendente.",
  },
} as const;
export async function postgresSourceCommand(
  vscode: typeof VSCode,
  context: VSCode.ExtensionContext,
  locale: keyof typeof copy,
  selected?: VSCode.WorkspaceFolder,
  valid: () => boolean = () => true,
  publish?: (value: unknown) => void,
  progress?: (phase: unknown) => void,
  fail?: (reason: RelationalFailure) => void,
) {
  const t = copy[locale] ?? copy.en;
  if (!vscode.workspace.isTrusted) return;
  const folders = (vscode.workspace.workspaceFolders ?? []).filter(
    (f) => f.uri.scheme === "file",
  );
  const folder =
    selected ??
    (folders.length === 1
      ? folders[0]
      : (
          await vscode.window.showQuickPick(
            folders.map((folder) => ({ label: folder.name, folder })),
            { placeHolder: t.folder },
          )
        )?.folder);
  if (!folder) return;
  const current = () =>
    valid() &&
    vscode.workspace.isTrusted &&
    (vscode.workspace.workspaceFolders ?? []).some(
      (f) => f.uri.toString() === folder.uri.toString(),
    );
  const controller = new AbortController(),
    listener = vscode.workspace.onDidChangeWorkspaceFolders(() => {
      if (!current()) controller.abort();
    });
  const timer = setInterval(() => {
    if (!current()) controller.abort();
  }, 100);
  try {
    const profileFile = await vscode.window.showInputBox({
      prompt: t.profile,
      value: "postgres-source.json",
      ignoreFocusOut: true,
    });
    const client = profileFile
      ? await vscode.window.showInputBox({
          prompt: t.client,
          ignoreFocusOut: true,
        })
      : undefined;
    if (!profileFile || !client || !current()) return;
    const result = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "Persistivo — PostgreSQL",
        cancellable: true,
      },
      async (_, token) => {
        const cancel = token.onCancellationRequested(() => controller.abort());
        if (token.isCancellationRequested) controller.abort();
        try {
          return await resolveOperationalEngine("postgresql").capture({
            root: projectPath(folder.uri),
            profileFile,
            client,
            current,
            signal: controller.signal,
            approve: async (r) => {
              if (!current() || controller.signal.aborted) return false;
              progress?.(r);
              const review = await vscode.workspace.openTextDocument({
                language: "json",
                content: JSON.stringify(r, null, 2) + "\n",
              });
              if (!current()) return false;
              await vscode.window.showTextDocument(review, {
                viewColumn: vscode.ViewColumn.Beside,
                preview: true,
              });
              const answer = await vscode.window.showInputBox({
                prompt:
                  (r.phase === "dns" ? t.dns : t.connect) + " " + t.approve,
                placeHolder: r.digest,
                ignoreFocusOut: true,
              });
              const approved =
                current() && !controller.signal.aborted && answer === r.digest;
              if (approved) progress?.("running");
              return approved;
            },
            password: async (key) => {
              const stored = await context.secrets.get(key);
              if (stored) {
                const chosen = await vscode.window.showQuickPick(
                  [t.use, t.replace, t.forget],
                  { placeHolder: t.saved },
                );
                if (!current() || controller.signal.aborted) return undefined;
                if (chosen === t.use) return stored;
                if (chosen === t.forget) {
                  await context.secrets.delete(key);
                  return undefined;
                }
                if (chosen !== t.replace) return undefined;
              }
              const value = await vscode.window.showInputBox({
                prompt: t.password,
                password: true,
                ignoreFocusOut: true,
              });
              if (
                value &&
                current() &&
                !controller.signal.aborted &&
                (await vscode.window.showInformationMessage(
                  t.store,
                  { modal: true },
                  t.yes,
                )) === t.yes &&
                current() &&
                !controller.signal.aborted
              )
                await context.secrets.store(key, value);
              return value;
            },
          });
        } finally {
          cancel.dispose();
        }
      },
    );
    if (!current() || controller.signal.aborted) return;
    publish?.({
      ...result.summary,
      snapshot: projectPostgresCatalog(
        importCatalogCapture(result.capture).snapshot,
      ),
    });
    const doc = await vscode.workspace.openTextDocument({
      language: "json",
      content: JSON.stringify(result.summary, null, 2) + "\n",
    });
    if (!current()) return;
    await vscode.window.showTextDocument(doc, {
      preview: true,
      viewColumn: vscode.ViewColumn.Beside,
    });
    if (
      current() &&
      (await vscode.window.showInformationMessage(
        t.preview,
        { modal: true },
        t.open,
      )) === t.open
    ) {
      const raw = await vscode.workspace.openTextDocument({
        language: "json",
        content: JSON.stringify(result.capture, null, 2) + "\n",
      });
      if (current())
        await vscode.window.showTextDocument(raw, {
          preview: true,
          viewColumn: vscode.ViewColumn.Beside,
        });
    }
  } catch (error) {
    if (current()) {
      fail?.(relationalFailure(error));
      void vscode.window.showWarningMessage(t.blocked);
    }
  } finally {
    clearInterval(timer);
    listener.dispose();
  }
}
