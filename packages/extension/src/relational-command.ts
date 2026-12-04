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
    archive:"Archive redacted M5 evidence",
    saveMarkdown:"Save M5 Markdown with approval",
    saveJUnit:"Save M5 JUnit with approval",
    baseline:"Baseline report SHA-256",
    history:"Review format",
    policyFile:"Policy file (JSON)",
    filter:"Optional archive or run digest prefix",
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
    waiver: "Engine-bound risk waiver JSON",
  },
  "es-AR": {
    engine: "Motor de base de datos",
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
    archive:"Archivar evidencia M5 redactada",
    saveMarkdown:"Guardar Markdown M5 con aprobación",
    saveJUnit:"Guardar JUnit M5 con aprobación",
    baseline:"SHA-256 del informe de referencia",
    history:"Formato de revisión",
    policyFile:"Archivo de política (JSON)",
    filter:"Prefijo opcional del digest de archivo o ejecución",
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
    waiver: "Política de excepciones del motor (JSON)",
  },
  "pt-BR": {
    engine: "Motor de banco de dados",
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
    archive:"Arquivar evidência M5 redigida",
    saveMarkdown:"Salvar Markdown M5 com aprovação",
    saveJUnit:"Salvar JUnit M5 com aprovação",
    baseline:"SHA-256 do relatório de referência",
    history:"Formato de revisão",
    policyFile:"Arquivo de política (JSON)",
    filter:"Prefixo opcional do digest de arquivo ou execução",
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
    waiver: "Política de exceções do motor (JSON)",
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
      const engine = await vscode.window.showQuickPick(engineFamilies(), {
        placeHolder: t.engine,
      });
      if (!engine || !current()) return;
      const version = await ask(t.version);
      if (!version || !current()) return;
      if (action === "engineCapabilities") {
        await show(resolveEngine(engine).describe(version));
        return;
      }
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
      const type=await vscode.window.showQuickPick(["legacy","M5"],{placeHolder:t.history});
      if(!type||!current()) return;
      if(type==="M5"){
        const {reviewM5StaticProject}=await import("../../adapters/src/m5-evidence-review.js");
        let targets:readonly (FindingTarget|null)[]|undefined;
        const report=await reviewM5StaticProject(root,engine,version,dir,v=>{targets=v;});
        if(current()) await show(report,false,targets);
      }else await show(await analyzeEngineDirectory(root, engine, version, dir));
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
        const type=await vscode.window.showQuickPick(["legacy","M5"],{placeHolder:t.history});
        if(!type || !current()) return;
        if(type==="M5") {
          const prefix=await ask(t.filter);
          if(prefix===undefined || !current()) return;
          const {m5History}=await import("../../adapters/src/m5-history.js");
          const history=await m5History(root,prefix||undefined);
          await show(history);
          if(!current()) return;
          const choices=history.rows.filter(row=>row.status==="VALID").map(row=>row.digest);
          if(!choices.length) return;
          const digest=await vscode.window.showQuickPick(choices,{placeHolder:t.digest});
          if(!digest||!current()) return;
          const {readM5Report}=await import("../../adapters/src/m5-evidence-review.js");
          const selected=await readM5Report(root,"m5-report-"+digest+".json");
          if(selected.sha256===digest&&current()) await show(selected);
        } else await show(await e.relationalHistory(root));
        return;
      }
      const id = selectedRun ?? (await ask(t.run));
      if (!id || !current()) return;
      if (action === "relationalCompare") {
        const other = await ask(t.run);
        if (!other || !current()) return;
        const type=await vscode.window.showQuickPick(["legacy","M5"],{placeHolder:t.history});
        if(!type || !current()) return;
        if(type==="M5") {
          const digest=await ask(t.baseline);
          if(!digest||!current()) return;
          const {reviewM5RelationalRun}=await import("../../adapters/src/m5-evidence-review.js");
          const {compareM5Reports}=await import("../../core/src/m5-evidence.js");
          const before=await reviewM5RelationalRun(root,id), after=await reviewM5RelationalRun(root,other);
          if(current()) await show(compareM5Reports(before,after,digest));
        } else await show(await e.compareRelationalEvidence(root,id,other));
        return;
      }
      if (action === "relationalGate") {
        const mode=await vscode.window.showQuickPick(["legacy","strict","regression-only","policy"] as const,{placeHolder:t.history});
        if(!mode||!current()) return;
        if(mode==="policy") {
          const file=await ask(t.policyFile,"m5-policy.json");
          if(!file||!current()) return;
          const {reviewM5Policy}=await import("../../adapters/src/m5-policy-review.js");
          const report=await reviewM5Policy(root,file);
          if(current()) await show(report);
        } else if(mode==="legacy") await show(await e.relationalGate(root,id));
        else {
          const {reviewM5RelationalRun}=await import("../../adapters/src/m5-evidence-review.js");
          const {evaluateM5Gate}=await import("../../core/src/m5-evidence.js");
          const report=await reviewM5RelationalRun(root,id);
          if(mode==="strict") {if(current()) await show(evaluateM5Gate(report,mode));}
          else {
            const baseline=await ask(t.run), digest=baseline?await ask(t.baseline):undefined;
            if(!baseline||!digest||!current()) return;
            const previous=await reviewM5RelationalRun(root,baseline);
            if(current()) await show(evaluateM5Gate(report,mode,previous,digest));
          }
        }
        return;
      }
      const format = await vscode.window.showQuickPick(
        ["json", "markdown", "junit","m5-json","m5-markdown","m5-junit",t.archive,t.saveMarkdown,t.saveJUnit],
        { placeHolder: t.format },
      );
      if(!format||!current()) return;
      if(format===t.archive || format===t.saveMarkdown || format===t.saveJUnit || format.startsWith("m5-")) {
        const {reviewM5RelationalRun}=await import("../../adapters/src/m5-evidence-review.js");
        const {formatM5Report}=await import("../../core/src/m5-evidence.js");
        const report=await reviewM5RelationalRun(root,id);
        if(!current()) return;
        publish?.(report);
        if(format===t.archive) {
          const {previewM5Archive,storeM5Archive}=await import("../../adapters/src/m5-history.js");
          const preview=await previewM5Archive(root,report);
          await show(preview,true);
          const answer=await ask(t.approve);
          if(answer!==preview.approvalSha256||!current()) return;
          const latest=await reviewM5RelationalRun(root,id);
          if(latest.sha256!==report.sha256||!current()) return;
          await show(await storeM5Archive(root,latest,answer,current),true);
          return;
        }
        if(format===t.saveMarkdown||format===t.saveJUnit){
          const {previewM5Export,storeM5Export}=await import("../../adapters/src/m5-export.js");
          const output=format===t.saveMarkdown?"markdown":"junit";
          const preview=await previewM5Export(root,report,output);
          await show(preview,true);
          const answer=await ask(t.approve);
          if(answer!==preview.approvalSha256||!current()) return;
          const latest=await reviewM5RelationalRun(root,id);
          if(latest.sha256!==report.sha256||!current()) return;
          await show(await storeM5Export(root,latest,output,answer,current),true);
          return;
        }
        const output=format.slice(3);
        if(output!=="json"&&output!=="markdown"&&output!=="junit") return;
        const doc=await vscode.workspace.openTextDocument({content:formatM5Report(report,output),language:output==="junit"?"xml":output});
        if(current()) await vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preview:true});
        return;
      }
      if(format!=="json"&&format!=="markdown"&&format!=="junit") return;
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
    if (action === "relationalSource") {
      const profileFile = await ask(t.profile, "server-source.json"),
        client = profileFile ? await ask(t.client) : undefined;
      if (!profileFile || !client || !current()) return;
      const { captureServerSource } = await import(
        "../../adapters/src/server-source.js"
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
      await show(report.snapshot);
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
