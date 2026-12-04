import { inspectSelectedProject } from "../../adapters/src/selected-project.js";
import {
  relationalFailure,
  type RelationalFailure,
} from "../../core/src/relational-failure.js";
import {
  recoverOwnedWorkspace,
  type OwnedSide,
} from "../../adapters/src/workspace-owned-recovery.js";
import type * as VSCode from "vscode";
import type { Locale } from "../../ui/src/i18n.js";
import type { PostgresAction } from "../../ui/src/actions.js";
import {
  buildWorkspacePlan,
  buildWorkspaceRecovery,
} from "../../adapters/src/workspace-plan.js";
import {
  reviewBoundWorkspace,
  reviewRecoveryWorkspace,
  reviewIndependentWorkspace,
} from "../../adapters/src/workspace-runtime-store.js";
import { resolveOperationalEngine } from "../../adapters/src/engine-operational-adapter.js";
import type { Approve } from "../../adapters/src/runtime-qualification.js";
const copy = {
  en: {
    config: "Workspace configuration (JSON file)",
    draft: "Runtime draft (JSON file)",
    selection: "Down/forward selection (JSON file)",
    optional:
      "Optional down/forward selection (leave empty to rehearse up only)",
    run: "Journal run ID",
    reviewFormat: "Evidence review format",
    parent: "Parent journal run ID",
    side: "Exact owned container side",
    approve: "Type the exact SHA-256 shown in the review to approve",
    title: "Persistivo — owned PostgreSQL",
    blocked: "Operation blocked, cancelled or not supported on this host.",
  },
  "es-AR": {
    config: "Configuración del workspace (archivo JSON)",
    draft: "Borrador de runtime (archivo JSON)",
    selection: "Selección down/forward (archivo JSON)",
    optional: "Selección down/forward opcional (vacío: solo up)",
    run: "ID de ejecución del journal",
    reviewFormat: "Formato de revisión de evidencia",
    parent: "ID de ejecución del journal padre",
    side: "Lado del contenedor propio exacto",
    approve: "Escribí el SHA-256 exacto mostrado en la revisión para aprobar",
    title: "Persistivo — PostgreSQL propio",
    blocked: "Operación bloqueada, cancelada o no soportada en este host.",
  },
  "pt-BR": {
    config: "Configuração do workspace (arquivo JSON)",
    draft: "Rascunho do runtime (arquivo JSON)",
    selection: "Seleção down/forward (arquivo JSON)",
    optional: "Seleção down/forward opcional (vazio: somente up)",
    run: "ID da execução do journal",
    reviewFormat: "Formato de revisão de evidência",
    parent: "ID da execução do journal pai",
    side: "Lado do contêiner próprio exato",
    approve: "Digite o SHA-256 exato exibido na revisão para autorizar",
    title: "Persistivo — PostgreSQL próprio",
    blocked: "Operação bloqueada, cancelada ou não suportada neste host.",
  },
} as const;
export async function postgresWorkspaceCommand(
  vscode: typeof VSCode,
  locale: Locale,
  action: Exclude<PostgresAction, "sourceCapture">,
  root: string,
  valid: () => boolean,
  publish?: (value: unknown) => void,
  progress?: (phase: unknown) => void,
  fail?: (reason: RelationalFailure) => void,
) {
  const t = copy[locale],
    current = () => valid() && vscode.workspace.isTrusted;
  const ask = async (prompt: string, value = "") =>
    current()
      ? await vscode.window.showInputBox({
          prompt,
          value,
          ignoreFocusOut: true,
        })
      : undefined;
  const show = async (value: unknown, review = false) => {
    if (!review) publish?.(value);
    if (!current()) return;
    const doc = await vscode.workspace.openTextDocument({
      language: "json",
      content: JSON.stringify(value, null, 2) + "\n",
    });
    if (current())
      await vscode.window.showTextDocument(doc, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: true,
      });
  };
  try {
    if (action === "workspaceCleanup") {
      const draft = await ask(t.draft, "runtime.json"),
        runId = draft ? await ask(t.parent) : undefined;
      if (!draft || !runId || !current()) return;
      const side = await vscode.window.showQuickPick(
        ["runtime", "origin", "destination"] as const,
        { placeHolder: t.side },
      );
      if (!side || !current()) return;
      const result = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: t.title,
          cancellable: true,
        },
        async (_progress, token) => {
          const cancelled = () => token.isCancellationRequested || !current();
          return recoverOwnedWorkspace({
            root,
            draft,
            runId,
            side: side as OwnedSide,
            current,
            cancelled,
            observer: progress,
            approve: async (review) => {
              if (cancelled() || Date.now() >= review.expiresAt) return false;
              progress?.({ ...review, phase: "cleanup" });
              await show(review, true);
              if (cancelled()) return false;
              const answer = await ask(t.approve);
              const approved =
                !cancelled() &&
                Date.now() < review.expiresAt &&
                answer === review.digest;
              if (approved) progress?.("running");
              return approved;
            },
          });
        },
      );
      await show(result);
      return;
    }
    const selected = await inspectSelectedProject(root);
    if (!current()) return;
    const project = await ask(
      t.config,
      selected.status === "configured" && selected.engine === "postgresql"
        ? selected.file
        : "persistivo.json",
    );
    if (!project || !current()) return;
    if (action === "workspacePlan") {
      const plan = await buildWorkspacePlan(root, project);
      await show({
        kind: "workspace-plan-review",
        engine: "postgresql",
        version: plan.manifest.version,
        planSha256: plan.planSha256,
        files: plan.manifest.sources.length,
        statements: plan.steps.length,
        tables: plan.model.tables.length,
        indexes: plan.model.indexes.length,
        planStages: [plan.manifest],
        release: "INCONCLUSIVE",
        executable: false,
      });
      return;
    }
    if (
      action === "workspaceRecoveryPlan" ||
      action === "workspaceRecoveryReview"
    ) {
      const selection = await ask(t.selection, "recovery.json");
      if (!selection || !current()) return;
      if (action === "workspaceRecoveryPlan") {
        const recovery = await buildWorkspaceRecovery(root, project, selection);
        await show({
          kind: "workspace-recovery-review",
          engine: "postgresql",
          version: recovery.up.manifest.version,
          selectionSha256: recovery.selectionSha256,
          planStages: [
            recovery.up.manifest,
            recovery.down.manifest,
            recovery.forward.manifest,
          ],
          release: "INCONCLUSIVE",
          executable: false,
        });
      } else {
        const id = await ask(t.run);
        if (id && current())
          await show(
            await reviewRecoveryWorkspace(root, project, selection, id),
          );
      }
      return;
    }
    if (
      action === "workspaceBoundReview" ||
      action === "workspaceIndependentReview"
    ) {
      const id = await ask(t.run);
      if (!id || !current()) return;
      const mode=await vscode.window.showQuickPick(["legacy","M5"],{placeHolder:t.reviewFormat});
      if(!mode||!current()) return;
      if(mode==="M5"){
        const draft=await ask(t.draft,"runtime.json");
        if(!draft||!current()) return;
        const {reviewM5Workspace}=await import("../../adapters/src/m5-workspace-evidence.js");
        const report=await reviewM5Workspace(root,project,draft,id,action==="workspaceIndependentReview");
        if(current()) await show(report);
        return;
      }
      await show(
        action === "workspaceBoundReview"
          ? await reviewBoundWorkspace(
              root,
              await buildWorkspacePlan(root, project),
              id,
            )
          : await reviewIndependentWorkspace(root, project, id),
      );
      return;
    }
    const draft = await ask(t.draft, "runtime.json");
    if (!draft || !current()) return;
    const selection =
      action === "workspaceRehearse" ? await ask(t.optional) : "";
    if (selection === undefined || !current()) return;
    const result = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: t.title,
        cancellable: true,
      },
      async (_progress, token) => {
        const cancelled = () => token.isCancellationRequested || !current();
        const approve: Approve = async (review) => {
          if (cancelled() || Date.now() >= review.expiresAt) return false;
          progress?.(review);
          await show(review, true);
          if (cancelled()) return false;
          const answer = await ask(t.approve);
          const approved =
            !cancelled() &&
            Date.now() < review.expiresAt &&
            answer === review.digest;
          if (approved) progress?.("running");
          return approved;
        };
        const options = {
          root,
          project,
          draft,
          selection: selection || undefined,
          approve,
          current,
          cancelled,
          observer: progress,
        };
        return resolveOperationalEngine("postgresql").rehearse(
          options,
          action === "workspaceIndependent",
        );
      },
    );
    await show(result);
  } catch (error) {
    if (current()) {
      fail?.(relationalFailure(error));
      void vscode.window.showWarningMessage(t.blocked);
    }
  }
}
