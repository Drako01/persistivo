import { relationalTraceTargets } from "../../adapters/src/relational-trace-targets.js";
import type { FindingTarget } from "../../adapters/src/finding-targets.js";
import {
  relationalFailure,
  type RelationalFailure,
} from "../../core/src/relational-failure.js";
import { relationalFailureMessage } from "../../ui/src/relational-failure.js";
import type * as VSCode from "vscode";
import type { Locale } from "../../ui/src/i18n.js";
import type { RelationalAction } from "../../ui/src/actions.js";
import {
  resolveEngine,
  engineFamilies,
} from "../../core/src/engine-registry.js";
import { analyzeEngineDirectory } from "../../adapters/src/engine-analysis.js";
import {
  inspectRelationalPlan,
  rehearseRelational,
} from "../../adapters/src/relational-service.js";
import { reviewRelationalJournal } from "../../adapters/src/relational-journal.js";
const copy = {
  en: {
    engine: "Database engine",
    createPolicy:
      "Create organization-policy.json without replacing an existing policy?",
    createPortfolio:
      "Create enterprise-portfolio.json without replacing existing evidence?",
    version: "Exact engine version",
    dir: "Project-relative SQL directory",
    file: "Project-relative JSON rehearsal plan",
    database: "SQLite filename at project root",
    run: "Journal run ID",
    digest: "Exact locally installed official image digest (sha256:...)",
    approve: "Type the review SHA-256 to authorize this phase",
    title: "Persistivo — owned relational rehearsal",
    blocked: "Operation blocked, cancelled or not supported on this host.",
    ledger: "Declared engine ledger JSON",
    snapshot: "Snapshot JSON filename",
    after: "Current snapshot JSON filename",
    format: "Evidence format",
    profile: "Metadata-only source profile (JSON)",
    client: "Absolute path of trusted engine client",
    password: "Metadata-only password",
    use: "Use stored credential",
    replace: "Replace credential",
    forget: "Forget credential",
    store: "Store in VS Code SecretStorage?",
    yes: "Store",
    config: "Engine configuration or manifest JSON",
    optionalLedger: "Optional engine-bound ledger JSON (leave blank to skip)",
    optionalPlan:
      "Optional fixture plan JSON (leave blank for chain-only review)",
    waiver: "Engine-bound risk waiver JSON",
    selection: "Framework selection JSON with ordered SQL exports",
    createFramework: "Create framework.json without replacing existing files?",
    createPhases:
      "Create framework-phases.json with the reviewed source digests, without replacing existing files?",
    create: "Create",
    consumer: "Select evidence consumer (file exchange only)",
    sarifConfirm:
      "Include relative SQL file paths and line numbers for Probato PR SARIF? No SQL text is exported.",
    exportPaths: "Include paths",
    sqlServerFile: "Project-relative T-SQL file",
  },
  "es-AR": {
    engine: "Motor de base de datos",
    createPolicy:
      "¿Crear organization-policy.json sin reemplazar una política existente?",
    createPortfolio:
      "¿Crear enterprise-portfolio.json sin reemplazar evidencia existente?",
    version: "Versión exacta del motor",
    dir: "Directorio SQL relativo al proyecto",
    file: "Plan JSON de ensayo relativo al proyecto",
    database: "Archivo SQLite en la raíz del proyecto",
    run: "ID de ejecución del journal",
    digest: "Digest exacto de imagen oficial instalada localmente (sha256:...)",
    approve: "Escribí el SHA-256 de la revisión para autorizar esta fase",
    title: "Persistivo — ensayo relacional propio",
    blocked: "Operación bloqueada, cancelada o no soportada en este host.",
    ledger: "Ledger declarado del motor (JSON)",
    snapshot: "Archivo JSON de snapshot",
    after: "Archivo JSON del snapshot actual",
    format: "Formato de evidencia",
    profile: "Perfil de fuente metadata-only (JSON)",
    client: "Ruta absoluta al cliente confiable del motor",
    password: "Contraseña de solo metadatos",
    use: "Usar credencial guardada",
    replace: "Reemplazar credencial",
    forget: "Olvidar credencial",
    store: "¿Guardar en SecretStorage de VS Code?",
    yes: "Guardar",
    config: "Configuración o manifiesto del motor (JSON)",
    optionalLedger: "Ledger opcional vinculado al motor (vacío para omitir)",
    optionalPlan:
      "Plan JSON opcional del fixture (vacío para revisar solo la cadena)",
    waiver: "Política de excepciones del motor (JSON)",
    selection: "JSON de selección de framework con exportaciones SQL ordenadas",
    createFramework:
      "¿Crear framework.json sin reemplazar archivos existentes?",
    createPhases:
      "¿Crear framework-phases.json con los hashes revisados, sin reemplazar archivos existentes?",
    create: "Crear",
    consumer: "Seleccioná el consumidor (solo intercambio de archivos)",
    sarifConfirm:
      "¿Incluir rutas SQL relativas y líneas para SARIF de Probato PR? No se exporta texto SQL.",
    exportPaths: "Incluir rutas",
    sqlServerFile: "Archivo T-SQL relativo al proyecto",
  },
  "pt-BR": {
    engine: "Motor de banco de dados",
    createPolicy:
      "Criar organization-policy.json sem substituir uma política existente?",
    createPortfolio:
      "Criar enterprise-portfolio.json sem substituir evidência existente?",
    version: "Versão exata do motor",
    dir: "Diretório SQL relativo ao projeto",
    file: "Plano JSON de ensaio relativo ao projeto",
    database: "Arquivo SQLite na raiz do projeto",
    run: "ID da execução do journal",
    digest: "Digest exato da imagem oficial instalada localmente (sha256:...)",
    approve: "Digite o SHA-256 da revisão para autorizar esta fase",
    title: "Persistivo — ensaio relacional próprio",
    blocked: "Operação bloqueada, cancelada ou não suportada neste host.",
    ledger: "Ledger declarado do motor (JSON)",
    snapshot: "Arquivo JSON de snapshot",
    after: "Arquivo JSON do snapshot atual",
    format: "Formato de evidência",
    profile: "Perfil de fonte somente metadados (JSON)",
    client: "Caminho absoluto do cliente confiável do motor",
    password: "Senha somente metadados",
    use: "Usar credencial armazenada",
    replace: "Substituir credencial",
    forget: "Esquecer credencial",
    store: "Armazenar no SecretStorage do VS Code?",
    yes: "Armazenar",
    config: "Configuração ou manifesto do motor (JSON)",
    optionalLedger: "Ledger opcional vinculado ao motor (vazio para omitir)",
    optionalPlan:
      "Plano JSON opcional do fixture (vazio para revisar somente a cadeia)",
    waiver: "Política de exceções do motor (JSON)",
    selection: "JSON de seleção de framework com exportações SQL ordenadas",
    createFramework: "Criar framework.json sem substituir arquivos existentes?",
    createPhases:
      "Criar framework-phases.json com os hashes revisados, sem substituir arquivos existentes?",
    create: "Criar",
    consumer: "Selecione o consumidor (somente intercâmbio de arquivos)",
    sarifConfirm:
      "Incluir caminhos SQL relativos e linhas para SARIF do Probato PR? Nenhum texto SQL é exportado.",
    exportPaths: "Incluir caminhos",
    sqlServerFile: "Arquivo T-SQL relativo ao projeto",
  },
} as const;
export async function relationalCommand(
  vscode: typeof VSCode,
  locale: Locale,
  action: RelationalAction,
  root: string,
  valid: () => boolean,
  context?: VSCode.ExtensionContext,
  publish?: (
    value: unknown,
    targets?: readonly (FindingTarget | null)[],
  ) => void,
  progress?: (phase: unknown) => void,
  fail?: (reason: RelationalFailure) => void,
  selectedRun?: string,
) {
  const t = copy[locale],
    current = () => valid() && vscode.workspace.isTrusted;
  const ask = (prompt: string, value = "") =>
    current()
      ? vscode.window.showInputBox({ prompt, value, ignoreFocusOut: true })
      : undefined;
  const show = async (
    value: unknown,
    review = false,
    targets?: readonly (FindingTarget | null)[],
  ) => {
    if (!review) publish?.(value, targets);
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
    if (
      action === "nativeConsumerImport" ||
      action === "nativeConsumerExport"
    ) {
      if (action === "nativeConsumerImport") {
        const consumer = await vscode.window.showQuickPick(
          ["noditrivo", "contractivo"],
          { placeHolder: t.consumer },
        );
        if (!consumer || !current()) return;
        const file = await ask(t.file, "consumer-evidence.json");
        if (!file || !current()) return;
        const { importNativeConsumerEvidence } = await import(
          "../../adapters/src/m6-native-contracts.js"
        );
        const result = await importNativeConsumerEvidence(root, file, consumer);
        if (current()) await show(result);
      } else {
        const consumer = await vscode.window.showQuickPick(
          ["orquestivo", "vivativo"],
          { placeHolder: t.consumer },
        );
        if (!consumer || !current()) return;
        const m = await import("../../core/src/m6-native-contracts.js");
        if (consumer === "orquestivo") {
          await show(m.orquestivoIntent());
          return;
        }
        const engine = await vscode.window.showQuickPick(
          ["postgresql", "mysql", "mariadb", "sqlserver", "mongodb"],
          { placeHolder: t.engine },
        );
        if (!engine || !current()) return;
        await show(m.vivativoAttachManifest(engine, null));
      }
      return;
    }
    if (action === "enterprisePortfolio") {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const selection = await ask(t.file, "enterprise-selection.json");
      if (!selection || !current()) return;
      const { previewEnterprisePortfolio, publishEnterprisePortfolio } =
        await import("../../adapters/src/enterprise-snapshot.js");
      const preview = await previewEnterprisePortfolio(root, selection, binding);
      if (!current()) return;
      await show(preview);
      if (!current()) return;
      const approval = await vscode.window.showInformationMessage(
        t.createPortfolio,
        { modal: true },
        t.create,
      );
      if (approval !== t.create || !current()) return;
      const answer = await ask(t.approve);
      if (!current() || answer !== preview.approvalSha256) return;
      const saved = await publishEnterprisePortfolio(
        root,
        selection,
        answer,
        current,
        binding,
      );
      if (current()) await show({ ...preview, ...saved });
      return;
    }
    if (action === "enterprisePolicy") {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const draft = await ask(t.config, "organization-policy-draft.json");
      if (!draft || !current()) return;
      const { previewOrganizationPolicyPublication, publishOrganizationPolicy } =
        await import("../../adapters/src/enterprise-policy.js");
      const preview = await previewOrganizationPolicyPublication(
        root,
        draft,
        binding,
      );
      if (!current()) return;
      await show(preview);
      if (!current()) return;
      const approval = await vscode.window.showInformationMessage(
        t.createPolicy,
        { modal: true },
        t.create,
      );
      if (approval !== t.create || !current()) return;
      const answer = await ask(t.approve);
      if (!current() || answer !== preview.approvalSha256) return;
      const saved = await publishOrganizationPolicy(
        root,
        draft,
        answer,
        current,
        binding,
      );
      if (current()) await show(saved);
      return;
    }
    if (action === "enterpriseHarnessConfig") {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const { previewHarnessMcpConfig } = await import(
        "../../adapters/src/mcp-harness-config.js"
      );
      const nodePrompt = {
        en: "Absolute path to a trusted standalone Node.js executable (22.16+)",
        "es-AR": "Ruta absoluta a un ejecutable Node.js independiente de confianza (22.16+)",
        "pt-BR": "Caminho absoluto do executável Node.js independente confiável (22.16+)",
      }[locale];
      const nodePath = process.versions.electron ? await ask(nodePrompt) : undefined;
      if (!current() || (process.versions.electron && !nodePath)) return;
      const result = await previewHarnessMcpConfig(root, nodePath, binding);
      if (current()) await show(result, true);
      return;
    }
    if (action === "enterpriseReview" || action === "enterpriseGate") {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const portfolio = await ask(t.file, "enterprise-portfolio.json");
      if (!portfolio || !current()) return;
      const policy = await ask(t.file, "organization-policy.json");
      if (!policy || !current()) return;
      const { enterpriseReview, enterpriseGate } = await import(
        "../../adapters/src/enterprise-review.js"
      );
      const result = await enterpriseReview(root, portfolio, policy, binding);
      if (current())
        await show(
          action === "enterpriseGate" ? enterpriseGate(result) : result,
        );
      return;
    }
    if (action === "m9History") {
      const family = await vscode.window.showQuickPick(
        ["mongodb", "sqlserver"],
        { placeHolder: t.engine },
      );
      if (!family || !current()) return;
      const { reviewM9History } = await import(
        "../../adapters/src/m9-history.js"
      );
      const { reviewM9JournalWithRecovery } = await import(
        "../../adapters/src/m9-journal-review.js"
      );
      let cursor: string | undefined;
      const nextLabel = {
        en: "Next page",
        "es-AR": "Página siguiente",
        "pt-BR": "Próxima página",
      }[locale];
      while (current()) {
        const history = await reviewM9History(root, family, cursor, current);
        if (!current()) return;
        await show(history);
        if (!current()) return;
        const choices = history.runs
          .filter((run) => run.status !== "unreadable")
          .map((run) => ({
            label: run.runId,
            description: run.claimedResult + " / " + run.cleanup,
            runId: run.runId,
            chainSha256: run.chainSha256,
          }));
        if (history.nextCursor)
          choices.push({
            label: nextLabel,
            description: "",
            runId: "",
            chainSha256: null,
          });
        if (!choices.length) return;
        const picked = await vscode.window.showQuickPick(choices, {
          placeHolder: t.run,
        });
        if (!picked || !current()) return;
        if (!picked.runId) {
          cursor = history.nextCursor ?? undefined;
          continue;
        }
        const plan = await ask(t.optionalPlan, "");
        if (plan === undefined || !current()) return;
        const result = await reviewM9JournalWithRecovery(
          root,
          family,
          picked.runId,
          plan || undefined,
          current,
        );
        if (result.chainSha256 !== picked.chainSha256)
          throw Error("M9_JOURNAL_CHANGED");
        if (current()) await show(result);
        return;
      }
      return;
    }
    if (action === "m9RestoreReview") {
      const family = await vscode.window.showQuickPick(
        ["mongodb", "sqlserver"],
        { placeHolder: t.engine },
      );
      if (!family || !current()) return;
      const origin = await ask(t.run);
      if (!origin || !current()) return;
      const destination = await ask(
        {
          en: "Destination journal run ID",
          "es-AR": "ID del journal de destino",
          "pt-BR": "ID do journal de destino",
        }[locale],
      );
      if (!destination || !current()) return;
      const plan = await ask(
        t.file,
        family === "mongodb" ? "mongo-plan.json" : "sqlserver-plan.json",
      );
      if (!plan || !current()) return;
      const { reviewM9RestorePair } = await import(
        "../../adapters/src/m9-journal.js"
      );
      const result = await reviewM9RestorePair(
        root,
        family,
        origin,
        destination,
        plan,
        current,
      );
      if (current()) await show(result);
      return;
    }
    if (action === "m9Journal" || action === "m9Cleanup") {
      const family = await vscode.window.showQuickPick(
        ["mongodb", "sqlserver"],
        { placeHolder: t.engine },
      );
      if (!family || !current()) return;
      const runId = await ask(t.run);
      if (!runId || !current()) return;
      if (action === "m9Journal") {
        const { reviewM9JournalWithRecovery } = await import(
          "../../adapters/src/m9-journal-review.js"
        );
        const plan = await ask(t.optionalPlan, "");
        if (plan === undefined || !current()) return;
        const result = await reviewM9JournalWithRecovery(
          root,
          family,
          runId,
          plan || undefined,
          current,
        );
        if (current()) await show(result);
        return;
      }
      const file = await ask(
        t.file,
        family === "mongodb" ? "mongo-plan.json" : "sqlserver-plan.json",
      );
      if (!file || !current()) return;
      const { recoverM9Owned } = await import(
        "../../adapters/src/m9-recovery.js"
      );
      const result = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: t.title,
          cancellable: true,
        },
        async (_progress, token) => {
          const controller = new AbortController();
          const sub = token.onCancellationRequested(() => controller.abort());
          const timer = setInterval(() => {
            if (!current() || token.isCancellationRequested) controller.abort();
          }, 100);
          try {
            return await recoverM9Owned(
              root,
              family,
              file,
              runId,
              async (phase) => {
                if (
                  !current() ||
                  controller.signal.aborted ||
                  Date.now() >= phase.expiresAt
                )
                  return false;
                progress?.({ ...phase, phase: "cleanup" });
                await show(phase, true);
                const answer = await ask(t.approve);
                return (
                  current() &&
                  !controller.signal.aborted &&
                  Date.now() < phase.expiresAt &&
                  answer === phase.digest
                );
              },
              controller.signal,
            );
          } finally {
            clearInterval(timer);
            sub.dispose();
          }
        },
      );
      if (current()) await show(result);
      return;
    }
    if (
      action === "mongoRehearse" ||
      action === "sqlServerRehearse" ||
      action === "mongoIndependent" ||
      action === "sqlServerIndependent"
    ) {
      const mongo = action === "mongoRehearse" || action === "mongoIndependent";
      const independent =
        action === "mongoIndependent" || action === "sqlServerIndependent";
      const file = await ask(
        t.file,
        mongo ? "mongo-plan.json" : "sqlserver-plan.json",
      );
      if (!file || !current()) return;
      const digest = await ask(t.digest);
      if (!digest || !current()) return;
      const m = await import("../../adapters/src/m9-mongo-runtime.js");
      const s = await import("../../adapters/src/m9-sqlserver-runtime.js");
      const rehearse = mongo
        ? independent
          ? m.rehearseMongoFixtureIndependent
          : m.rehearseMongoFixture
        : independent
          ? s.rehearseSqlServerFixtureIndependent
          : s.rehearseSqlServerFixture;
      const result = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: t.title,
          cancellable: true,
        },
        async (_progress, token) => {
          const controller = new AbortController();
          const sub = token.onCancellationRequested(() => controller.abort());
          const timer = setInterval(() => {
            if (!current() || token.isCancellationRequested) controller.abort();
          }, 100);
          try {
            return await rehearse(
              root,
              file,
              digest,
              async (phase) => {
                if (
                  !current() ||
                  controller.signal.aborted ||
                  Date.now() >= phase.expiresAt
                )
                  return false;
                progress?.(phase);
                await show(phase, true);
                const answer = await ask(t.approve);
                const approved =
                  current() &&
                  !controller.signal.aborted &&
                  Date.now() < phase.expiresAt &&
                  answer === phase.digest;
                if (approved) progress?.("running");
                return approved;
              },
              controller.signal,
              progress,
            );
          } finally {
            clearInterval(timer);
            sub.dispose();
          }
        },
      );
      if (current()) await show(result);
      return;
    }
    if (action === "mongoFixturePlan" || action === "sqlServerFixturePlan") {
      const mongo = action === "mongoFixturePlan";
      const file = await ask(
        t.file,
        mongo ? "mongo-plan.json" : "sqlserver-plan.json",
      );
      if (!file || !current()) return;
      const inspect = mongo
        ? (await import("../../adapters/src/m9-mongo-plan.js"))
            .inspectMongoFixturePlan
        : (await import("../../adapters/src/m9-sqlserver-plan.js"))
            .inspectSqlServerFixturePlan;
      const result = await inspect(root, file);
      if (current()) await show(result);
      return;
    }
    if (
      action === "sqlServerBatches" ||
      action === "mongoMetadataCompare" ||
      action === "sqlServerMetadataCompare"
    ) {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const file = await ask(
        action === "sqlServerBatches" ? t.sqlServerFile : t.snapshot,
        action === "sqlServerBatches" ? "migration.sql" : "before.json",
      );
      if (!file || !current()) return;
      const {
        reviewSqlServerBatches,
        reviewMongoMetadata,
        reviewSqlServerCatalogs,
      } = await import("../../adapters/src/m9-static.js");
      if (action === "sqlServerBatches") {
        let targets: readonly FindingTarget[] | undefined;
        const result = await reviewSqlServerBatches(
          root,
          file,
          (value) => {
            targets = value;
          },
          binding,
        );
        if (current()) await show(result, false, targets);
      } else {
        const after = await ask(t.after, "after.json");
        if (!after || !current()) return;
        const result = await (
          action === "sqlServerMetadataCompare"
            ? reviewSqlServerCatalogs
            : reviewMongoMetadata
        )(root, file, after, binding);
        if (current()) await show(result);
      }
      return;
    }
    if (action === "scopedExchangeExport") {
      const file = await ask(t.config, "framework.json");
      if (!file || !current()) return;
      const { consumers } = await import(
        "../../core/src/ecosystem-evidence.js"
      );
      const consumer = await vscode.window.showQuickPick([...consumers], {
        placeHolder: t.consumer,
      });
      if (!consumer || !current()) return;
      if (consumer === "probato-pr") {
        const approval = await vscode.window.showWarningMessage(
          t.sarifConfirm,
          { modal: true },
          t.exportPaths,
        );
        if (!current()) return;
        if (approval === t.exportPaths) {
          const { exportProbatoSarif } = await import(
            "../../adapters/src/m6-probato.js"
          );
          const result = await exportProbatoSarif(root, file);
          if (current()) await show(result, true);
        }
        return;
      }
      const { exportScopedExchange, exportVinculivoEvidence } = await import(
        "../../adapters/src/m6-exchange.js"
      );
      const envelope =
        consumer === "vinculivo"
          ? await exportVinculivoEvidence(root, file)
          : await exportScopedExchange(root, file, consumer);
      if (current()) await show(envelope, true);
      return;
    }
    if (action === "frameworkPhases") {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const selection = await ask(t.selection, "framework-phases.json");
      if (!selection || !current()) return;
      const ledger = await ask(t.optionalLedger, "");
      if (ledger === undefined || !current()) return;
      const {
        reviewFrameworkPhases,
        previewFrameworkPhaseSelection,
        publishFrameworkPhaseSelection,
      } = await import("../../adapters/src/framework-phase-review.js");
      let targets: readonly (FindingTarget | null)[] = [];
      const report = await reviewFrameworkPhases(
        root,
        selection,
        ledger || undefined,
        (value) => {
          targets = value;
        },
        binding,
      );
      if (current()) await show(report, false, targets);
      if (
        !current() ||
        report.sourceBound ||
        selection === "framework-phases.json"
      )
        return;
      const preview = await previewFrameworkPhaseSelection(
        root,
        selection,
        binding,
      );
      if (!current() || preview.selectionSha256 !== report.selectionSha256)
        return;
      if (
        preview.manifest.entries.some(
          (entry, index) =>
            entry.upSha256 !==
              report.migrations[index]?.upReview.sourceSha256 ||
            (entry.down &&
              entry.downSha256 !==
                report.migrations[index]?.downReview?.sourceSha256),
        )
      )
        throw Error("FRAMEWORK_SELECTION_CHANGED");
      await show(preview.manifest, true);
      if (!current()) return;
      const approval = await vscode.window.showInformationMessage(
        t.createPhases,
        { modal: true },
        t.create,
      );
      if (approval !== t.create || !current()) return;
      await publishFrameworkPhaseSelection(
        root,
        selection,
        preview.approvalSha256,
        current,
        binding,
      );
      if (current()) {
        const review = await reviewFrameworkPhases(
          root,
          "framework-phases.json",
          ledger || undefined,
          (value) => {
            targets = value;
          },
          binding,
        );
        if (current()) await show(review, false, targets);
      }
      return;
    }
    if (action === "frameworkDiscover") {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const { discoverableFrameworks } = await import(
        "../../core/src/framework-discovery.js"
      );
      const framework = await vscode.window.showQuickPick([
        ...discoverableFrameworks,
      ]);
      if (!framework || !current()) return;
      const engine = await vscode.window.showQuickPick(
        [...engineFamilies(), "sqlserver"],
        { placeHolder: t.engine },
      );
      if (!engine || !current()) return;
      const version = await ask(t.version);
      if (!version || !current()) return;
      const directory = await ask(t.dir, "migrations");
      if (!directory || !current()) return;
      const { previewNativeDiscovery, publishNativeDiscovery } = await import(
        "../../adapters/src/framework-discovery.js"
      );
      const ledger = framework === "flyway" ? await ask(t.optionalLedger) : "";
      if (ledger === undefined || !current()) return;
      const input = {
        framework,
        engine,
        version,
        directory,
        ...(ledger ? { ledger } : {}),
      };
      let discoveryTargets: readonly FindingTarget[] = [];
      const preview = await previewNativeDiscovery(
        root,
        input,
        (value) => {
          discoveryTargets = value;
        },
        binding,
      );
      if (!current()) return;
      await show(preview.report, false, discoveryTargets);
      if (!current()) return;
      const approval = await vscode.window.showInformationMessage(
        t.createPhases,
        { modal: true },
        t.create,
      );
      if (approval !== t.create || !current()) return;
      await publishNativeDiscovery(
        root,
        input,
        preview.approvalSha256,
        current,
        binding,
      );
      if (!current()) return;
      const { reviewFrameworkPhases } = await import(
        "../../adapters/src/framework-phase-review.js"
      );
      let targets: readonly (FindingTarget | null)[] = [];
      const review = await reviewFrameworkPhases(
        root,
        "framework-phases.json",
        undefined,
        (value) => {
          targets = value;
        },
        binding,
      );
      if (current()) await show(review, false, targets);
      return;
    }
    if (action === "sqlServerFramework") {
      const manifest = await ask(t.config, "framework.json");
      if (!manifest || !current()) return;
      const ledger = await ask(t.optionalLedger, "ledger.json");
      if (!ledger || !current()) return;
      const { reviewSqlServerFramework } = await import(
        "../../adapters/src/sqlserver-framework-ledger.js"
      );
      const result = await reviewSqlServerFramework(root, manifest, ledger);
      if (current()) await show(result);
      return;
    }
    if (action === "liquibaseTextManifest") {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const engine = await vscode.window.showQuickPick(
        [...engineFamilies(), "sqlserver"],
        { placeHolder: t.engine },
      );
      if (!engine || !current()) return;
      const file = await ask(t.file, "changelog.xml");
      if (!file || !current()) return;
      const version = await ask(t.version);
      if (!version || !current()) return;
      const { previewFrameworkManifest, publishFrameworkManifest } =
        await import("../../adapters/src/framework-manifest-publication.js");
      const selection = { kind: "liquibase" as const, file, version, engine };
      const preview = await previewFrameworkManifest(root, selection, binding);
      if (!current()) return;
      await show(preview.manifest, true);
      if (!current()) return;
      const approval = await vscode.window.showInformationMessage(
        preview.outputFile === "framework-phases.json"
          ? t.createPhases
          : t.createFramework,
        { modal: true },
        t.create,
      );
      if (approval !== t.create || !current()) return;
      await publishFrameworkManifest(
        root,
        selection,
        preview.approvalSha256,
        current,
        binding,
      );
      if (!current()) return;
      let targets: readonly (FindingTarget | null)[] | undefined;
      const capture = (value: readonly (FindingTarget | null)[]) => {
        targets = value;
      };
      const result =
        preview.outputFile === "framework-phases.json"
          ? await (
              await import("../../adapters/src/framework-phase-review.js")
            ).reviewFrameworkPhases(
              root,
              preview.outputFile,
              undefined,
              capture,
              binding,
            )
          : await (
              await import("../../adapters/src/engine-framework.js")
            ).analyzeEngineFramework(
              root,
              preview.outputFile,
              undefined,
              capture,
              binding,
            );
      if (current()) await show(result, false, targets);
      return;
    }
    if (action === "engineFrameworkSetup") {
      const { rootGuard } = await import(
        "../../adapters/src/runtime-journal-store.js"
      );
      const binding = await rootGuard(root);
      const file = await ask(t.selection, "framework-selection.json");
      if (!file || !current()) return;
      const { previewFrameworkManifest, publishFrameworkManifest } =
        await import("../../adapters/src/framework-manifest-publication.js");
      const selection = { kind: "sql-export" as const, file };
      const preview = await previewFrameworkManifest(root, selection, binding);
      if (!current()) return;
      await show(preview.manifest, true);
      if (!current()) return;
      const approval = await vscode.window.showInformationMessage(
        t.createFramework,
        { modal: true },
        t.create,
      );
      if (approval !== t.create || !current()) return;
      await publishFrameworkManifest(
        root,
        selection,
        preview.approvalSha256,
        current,
        binding,
      );
      if (!current()) return;
      const { analyzeEngineFramework } = await import(
        "../../adapters/src/engine-framework.js"
      );
      let targets: readonly (FindingTarget | null)[] | undefined;
      const result = await analyzeEngineFramework(
        root,
        "framework.json",
        undefined,
        (value) => {
          targets = value;
        },
        binding,
      );
      if (current()) await show(result, false, targets);
      return;
    }
    if (action === "m5Review") {
      const { m5Command } = await import("./m5-command.js");
      await m5Command(vscode, locale, root, current, publish);
      return;
    }
    if (
      action === "engineProject" ||
      action === "enginePolicy" ||
      action === "engineFramework"
    ) {
      const file = await ask(
        t.config,
        action === "engineFramework"
          ? "framework.json"
          : "persistivo-engine.json",
      );
      if (!file || !current()) return;
      if (action === "engineFramework") {
        const ledger = await ask(t.optionalLedger, "");
        if (ledger === undefined || !current()) return;
        const { analyzeEngineFramework } = await import(
          "../../adapters/src/engine-framework.js"
        );
        let targets: readonly (FindingTarget | null)[] | undefined;
        const result = await analyzeEngineFramework(
          root,
          file,
          ledger || undefined,
          (value) => {
            targets = value;
          },
        );
        await show(result, false, targets);
        return;
      }
      const waiver =
        action === "enginePolicy"
          ? await ask(t.waiver, "risk-waivers.json")
          : undefined;
      if ((action === "enginePolicy" && !waiver) || !current()) return;
      const { analyzeEngineProject } = await import(
        "../../adapters/src/engine-project.js"
      );
      let targets: readonly (FindingTarget | null)[] | undefined;
      const result = await analyzeEngineProject(root, file, waiver, (value) => {
        targets = value;
      });
      await show(result, false, targets);
      return;
    }
    if (
      action === "engineCapabilities" ||
      action === "engineAnalyze" ||
      action === "engineLedger"
    ) {
      const { productEngineFamilies, describeProductEngine } = await import(
        "../../core/src/product-engine-registry.js"
      );
      const engine = await vscode.window.showQuickPick(
        action === "engineCapabilities"
          ? productEngineFamilies()
          : engineFamilies(),
        {
          placeHolder: t.engine,
        },
      );
      if (!engine || !current()) return;
      const version = await ask(t.version);
      if (!version || !current()) return;
      if (action === "engineCapabilities") {
        await show(describeProductEngine(engine, version));
        return;
      }
      if (engine === "mongodb" || engine === "sqlserver") return;
      const dir = await ask(t.dir, "migrations");
      if (!dir || !current()) return;
      if (action === "engineLedger") {
        const file = await ask(t.ledger, "ledger.json");
        if (file && current()) {
          const { reviewEngineLedger } = await import(
            "../../adapters/src/relational-ledger.js"
          );
          await show(
            await reviewEngineLedger(root, engine, version, dir, file),
          );
        }
        return;
      }
      await show(await analyzeEngineDirectory(root, engine, version, dir));
      return;
    }
    if (action === "sqliteCatalog") {
      const file = await ask(t.database);
      if (!file || !current()) return;
      const { captureLocalSqliteCatalog } = await import(
        "../../adapters/src/relational-catalog-service.js"
      );
      await show(await captureLocalSqliteCatalog(root, file));
      return;
    }
    if (action === "relationalCatalog" || action === "relationalDrift") {
      const before = await ask(t.snapshot, "snapshot.json"),
        after =
          action === "relationalDrift" && before
            ? await ask(t.after, "after.json")
            : undefined;
      if (!before || (action === "relationalDrift" && !after) || !current())
        return;
      const { reviewCatalogFiles } = await import(
        "../../adapters/src/relational-catalog-service.js"
      );
      let targets: readonly FindingTarget[] | undefined;
      const report = await reviewCatalogFiles(root, before, after, (value) => {
        targets = value;
      });
      await show(report, false, targets);
      return;
    }
    if (
      action === "relationalEvidence" ||
      action === "relationalHistory" ||
      action === "relationalGate" ||
      action === "relationalCompare"
    ) {
      const e = await import("../../adapters/src/relational-evidence.js");
      if (action === "relationalHistory") {
        await show(await e.relationalHistory(root));
        return;
      }
      const id = selectedRun ?? (await ask(t.run));
      if (!id || !current()) return;
      if (action === "relationalCompare") {
        const other = await ask(t.run);
        if (other && current())
          await show(await e.compareRelationalEvidence(root, id, other));
        return;
      }
      if (action === "relationalGate") {
        await show(await e.relationalGate(root, id));
        return;
      }
      const format = await vscode.window.showQuickPick(
        ["json", "markdown", "junit"] as const,
        { placeHolder: t.format },
      );
      if (
        (format !== "json" && format !== "markdown" && format !== "junit") ||
        !current()
      )
        return;
      const evidence = await e.readRelationalEvidence(root, id);
      if (current()) publish?.(evidence);
      const value = e.formatRelationalEvidence(evidence, format);
      if (current()) {
        const doc = await vscode.workspace.openTextDocument({
          content: value,
          language: format === "junit" ? "xml" : format,
        });
        if (current())
          await vscode.window.showTextDocument(doc, {
            viewColumn: vscode.ViewColumn.Beside,
            preview: true,
          });
      }
      return;
    }
    if (action === "relationalSource" || action === "m9Source") {
      const profileFile = await ask(
          t.profile,
          action === "m9Source" ? "m9-source.json" : "server-source.json",
        ),
        client = profileFile ? await ask(t.client) : undefined;
      if (!profileFile || !client || !current()) return;
      const captureServerSource =
        action === "m9Source"
          ? (await import("../../adapters/src/m9-source.js")).captureM9Source
          : (await import("../../adapters/src/server-source.js"))
              .captureServerSource;
      const report = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: t.title,
          cancellable: true,
        },
        async (_progress, token) => {
          const controller = new AbortController(),
            sub = token.onCancellationRequested(() => controller.abort());
          const timer = setInterval(() => {
            if (!current() || token.isCancellationRequested) controller.abort();
          }, 100);
          try {
            return await captureServerSource({
              root,
              profileFile,
              client,
              current,
              signal: controller.signal,
              approve: async (phase) => {
                if (!current() || controller.signal.aborted) return false;
                progress?.(phase);
                await show(phase, true);
                const response = await ask(t.approve);
                const approved =
                  current() &&
                  !controller.signal.aborted &&
                  response === phase.digest;
                if (approved) progress?.("running");
                return approved;
              },
              password: async (key) => {
                const existing = await context?.secrets.get(key);
                if (existing) {
                  const choice = await vscode.window.showQuickPick(
                    [t.use, t.replace, t.forget],
                    { placeHolder: t.password },
                  );
                  if (!current() || controller.signal.aborted) return;
                  if (choice === t.use) return existing;
                  if (choice === t.forget) {
                    await context?.secrets.delete(key);
                    return;
                  }
                  if (choice !== t.replace) return;
                }
                const value = await vscode.window.showInputBox({
                  prompt: t.password,
                  password: true,
                  ignoreFocusOut: true,
                });
                if (
                  value &&
                  context &&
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
            clearInterval(timer);
            sub.dispose();
          }
        },
      );
      await show(action === "m9Source" ? report : report.snapshot);
      return;
    }
    if (action === "relationalJournal") {
      const id = selectedRun ?? (await ask(t.run));
      if (id && current()) {
        const { attachCleanupReview } = await import(
          "../../adapters/src/cleanup-review-projection.js"
        );
        const report = await reviewRelationalJournal(root, id);
        await show(await attachCleanupReview(root, report));
      }
      return;
    }
    const file = await ask(t.file, "relational.json");
    if (!file || !current()) return;
    const review = await inspectRelationalPlan(root, file);
    if (action === "relationalPlan") {
      await show(review);
      return;
    }
    if (action === "relationalCleanup") {
      const id = await ask(t.run);
      if (!id || !current()) return;
      const { recoverRelationalOwnership } = await import(
        "../../adapters/src/relational-ownership.js"
      );
      const report = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: t.title,
          cancellable: true,
        },
        async (_progress, token) => {
          const controller = new AbortController(),
            sub = token.onCancellationRequested(() => controller.abort());
          const timer = setInterval(() => {
            if (!current() || token.isCancellationRequested) controller.abort();
          }, 100);
          try {
            return await recoverRelationalOwnership({
              root,
              file,
              runId: id,
              current,
              signal: controller.signal,
              observer: progress,
              approve: async (phase) => {
                if (!current() || controller.signal.aborted) return false;
                progress?.({ ...phase, phase: "cleanup" });
                await show(phase, true);
                const answer = await ask(t.approve);
                const approved =
                  current() &&
                  !controller.signal.aborted &&
                  answer === phase.digest;
                if (approved) progress?.("running");
                return approved;
              },
            });
          } finally {
            clearInterval(timer);
            sub.dispose();
          }
        },
      );
      await show(report);
      return;
    }
    const digest =
      review.plan.engine === "sqlite" ? undefined : await ask(t.digest);
    if ((review.plan.engine !== "sqlite" && !digest) || !current()) return;
    const report = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: t.title,
        cancellable: true,
      },
      async (_progress, token) => {
        const controller = new AbortController(),
          sub = token.onCancellationRequested(() => controller.abort());
        const timer = setInterval(() => {
          if (!current() || token.isCancellationRequested) controller.abort();
        }, 100);
        try {
          return await rehearseRelational(
            root,
            file,
            digest,
            async (phase) => {
              if (
                !current() ||
                controller.signal.aborted ||
                Date.now() >= phase.expiresAt
              )
                return false;
              progress?.(phase);
              await show(phase, true);
              const response = await ask(t.approve);
              const approved =
                current() &&
                !controller.signal.aborted &&
                Date.now() < phase.expiresAt &&
                response === phase.digest;
              if (approved) progress?.("running");
              return approved;
            },
            controller.signal,
            progress,
          );
        } finally {
          clearInterval(timer);
          sub.dispose();
        }
      },
    );
    const targets = await relationalTraceTargets(
      root,
      file,
      report.sourceTrace,
    );
    await show(
      { ...report, traceSourceLinks: targets.map(Boolean) },
      false,
      targets,
    );
  } catch (error) {
    if (current()) {
      const reason = relationalFailure(error);
      fail?.(reason);
      void vscode.window.showWarningMessage(
        relationalFailureMessage(locale, reason),
      );
    }
  }
}
