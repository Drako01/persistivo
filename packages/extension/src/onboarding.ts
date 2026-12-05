import { parseEngineProjectConfig } from "../../core/src/engine-project-config.js";
import { saveNewReviewedConfiguration } from "../../adapters/src/engine-config-publication.js";
import { rootGuard } from "../../adapters/src/runtime-journal-store.js";
import { type EngineFamily } from "../../core/src/engine-registry.js";
import { readEngineDirectoryReview } from "../../adapters/src/engine-analysis.js";
import type { Locale } from "../../ui/src/i18n.js";
import type * as VSCode from "vscode";
import type { RelationalAction } from "../../ui/src/actions.js";

const copy = {
  en: {
    engine: "Select database engine",
    version: "Exact engine version",
    directory: "Migration directory relative to this project",
    save: "Create new persistivo-engine.json in this project?",
    create: "Create configuration",
    review: "Review offline configuration (no database connection)",
    invalid: "Invalid relative directory or engine version",
  },
  "es-AR": {
    engine: "Seleccioná el motor de base de datos",
    version: "Versión exacta del motor",
    directory: "Directorio de migraciones relativo al proyecto",
    save: "¿Crear persistivo-engine.json nuevo en este proyecto?",
    create: "Crear configuración",
    review: "Revisar configuración offline (sin conexión a la base)",
    invalid: "Directorio relativo o versión del motor inválidos",
  },
  "pt-BR": {
    engine: "Selecione o motor de banco de dados",
    version: "Versão exata do motor",
    directory: "Diretório de migrações relativo ao projeto",
    save: "Criar novo persistivo-engine.json neste projeto?",
    create: "Criar configuração",
    review: "Revisar configuração offline (sem conexão ao banco)",
    invalid: "Diretório relativo ou versão do motor inválidos",
  },
} as const;
export const defaultVersions: Readonly<Record<EngineFamily, string>> =
  Object.freeze({
    postgresql: "16.16",
    mysql: "8.4.4",
    mariadb: "11.4.5",
    sqlite: "3.49.1",
  });
export function onboardingConfig(
  engine: unknown,
  version: string,
  directory: string,
) {
  return parseEngineProjectConfig(
    { schemaVersion: 1, engine, version, directory, mode: "offline" },
    true,
  );
}
export async function onboard(
  vscode: typeof VSCode,
  locale: Locale,
  root: string,
  current: () => boolean,
) {
  const t = copy[locale];
  if (!current()) return;
  const guard = await rootGuard(root);
  const selected = await vscode.window.showQuickPick(
    [...Object.keys(defaultVersions), "sqlserver", "mongodb"],
    { placeHolder: t.engine },
  );
  if (selected === "sqlserver" || selected === "mongodb") {
    return onboardM9(vscode, locale, root, current, selected, guard);
  }
  const engine =
    selected && Object.hasOwn(defaultVersions, selected)
      ? (selected as EngineFamily)
      : undefined;
  if (!engine || !current()) return;
  const version = await vscode.window.showInputBox({
    prompt: t.version,
    value: defaultVersions[engine],
  });
  if (!version || !current()) return;
  const directory = await vscode.window.showInputBox({
    prompt: t.directory,
    value: "migrations",
  });
  if (!directory || !current()) return;
  const config = onboardingConfig(engine, version, directory);
  const { report, verify } = await readEngineDirectoryReview(
    root,
    config.engine,
    config.version,
    config.directory,
    guard,
  );
  if (!current()) return;
  const document = await vscode.workspace.openTextDocument({
    language: "json",
    content: JSON.stringify(config, null, 2) + "\n",
  });
  if (!current()) return;
  await vscode.window.showTextDocument(document, {
    viewColumn: vscode.ViewColumn.Beside,
    preview: true,
  });
  if (!current()) return;
  const answer = await vscode.window.showInformationMessage(
    t.save,
    { modal: true },
    t.create,
  );
  if (!current()) return;
  if (answer === t.create) {
    const saved = await saveNewReviewedConfiguration(
      root,
      "persistivo-engine.json",
      config,
      current,
      guard,
      verify,
    );
    await guard.verify();
    if (current()) return { ...report, configSha256: saved.sha256 };
  }
  await verify();
  if (current()) return report;
}

export async function onboardM9(
  vscode: typeof VSCode,
  locale: Locale,
  root: string,
  current: () => boolean,
  engine: "sqlserver" | "mongodb",
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  if (!current()) return;
  const guard = binding ?? (await rootGuard(root));
  await guard.verify();
  const t = copy[locale];
  const words = {
    en: {
      rows: "Synthetic fixture rows (8–100)",
      seed: "Deterministic seed (0–4294967295)",
      save: "Create this new synthetic fixture plan? No connection or execution.",
    },
    "es-AR": {
      rows: "Filas sintéticas (8–100)",
      seed: "Semilla determinista (0–4294967295)",
      save: "¿Crear este plan sintético nuevo? No conecta ni ejecuta.",
    },
    "pt-BR": {
      rows: "Linhas sintéticas (8–100)",
      seed: "Semente determinística (0–4294967295)",
      save: "Criar este novo plano sintético? Sem conexão ou execução.",
    },
  }[locale];
  const ask = async (prompt: string, value: string) =>
    current()
      ? vscode.window.showInputBox({ prompt, value, ignoreFocusOut: true })
      : undefined;
  const version = await ask(
    t.version,
    engine === "mongodb" ? "8.0.0" : "16.0.1000.6",
  );
  if (!version || !current()) return;
  const rows = await ask(words.rows, "16");
  if (rows === undefined || !current()) return;
  const seed = await ask(words.seed, "42");
  if (seed === undefined || !current()) return;
  if (!/^\d+$/.test(rows) || !/^\d+$/.test(seed))
    throw Error("M9_PLAN_INVALID");
  const scenarios = {
    en: {
      prompt: "Synthetic scenario",
      safe: "Expected successful migration",
      regressed: "Missing backfill (expected integrity failure)",
      balanced: "Balanced corruption (same total, changed values)",
    },
    "es-AR": {
      prompt: "Escenario sintético",
      safe: "Migración exitosa esperada",
      regressed: "Backfill omitido (fallo de integridad esperado)",
      balanced: "Corrupción compensada (mismo total, valores distintos)",
    },
    "pt-BR": {
      prompt: "Cenário sintético",
      safe: "Migração bem-sucedida esperada",
      regressed: "Backfill ausente (falha de integridade esperada)",
      balanced: "Corrupção compensada (mesmo total, valores alterados)",
    },
  }[locale];
  const scenario = await vscode.window.showQuickPick(
    [
      { label: scenarios.safe, value: "safe" as const },
      { label: scenarios.regressed, value: "regressed" as const },
      { label: scenarios.balanced, value: "same-total" as const },
    ],
    { placeHolder: scenarios.prompt },
  );
  if (!scenario || !current()) return;
  const base = {
    schemaVersion: 1,
    version,
    rows: Number(rows),
    seed: Number(seed),
    variant: scenario.value,
  };
  const topologyCopy = {
    en: {
      prompt: "MongoDB synthetic topology",
      standalone: "Standalone",
      replica: "Single-node replica set (DML transaction probe)",
    },
    "es-AR": {
      prompt: "Topología sintética MongoDB",
      standalone: "Standalone",
      replica: "Replica set de un nodo (prueba de transacción DML)",
    },
    "pt-BR": {
      prompt: "Topologia sintética MongoDB",
      standalone: "Standalone",
      replica: "Replica set de um nó (teste de transação DML)",
    },
  }[locale];
  let topology: "standalone" | "single-node-replica" = "standalone";
  if (engine === "mongodb") {
    const choice = await vscode.window.showQuickPick(
      [
        { label: topologyCopy.standalone, value: "standalone" as const },
        { label: topologyCopy.replica, value: "single-node-replica" as const },
      ],
      { placeHolder: topologyCopy.prompt },
    );
    if (!choice || !current()) return;
    topology = choice.value;
  }
  const plan =
    engine === "mongodb"
      ? (await import("../../core/src/mongodb-plan.js")).parseMongoFixturePlan({
          ...base,
          kind: "mongodb-synthetic-plan",
          topology,
        })
      : (
          await import("../../core/src/sqlserver-fixture-plan.js")
        ).parseSqlServerFixturePlan({
          ...base,
          kind: "sqlserver-synthetic-plan",
          license: "developer-nonproduction",
        });
  const file = engine === "mongodb" ? "mongo-plan.json" : "sqlserver-plan.json";
  const doc = await vscode.workspace.openTextDocument({
    language: "json",
    content: JSON.stringify(plan, null, 2) + "\n",
  });
  if (!current()) return;
  await vscode.window.showTextDocument(doc, {
    viewColumn: vscode.ViewColumn.Beside,
    preview: true,
  });
  if (!current()) return;
  const answer = await vscode.window.showInformationMessage(
    words.save + " " + file,
    { modal: true },
    t.create,
  );
  if (answer !== t.create || !current()) return;
  const saved = await (
    await import("../../adapters/src/engine-config-publication.js")
  ).saveNewReviewedConfiguration(root, file, plan, current, guard);
  if (!current()) return;
  const report =
    engine === "mongodb"
      ? await (
          await import("../../adapters/src/m9-mongo-plan.js")
        ).inspectMongoFixturePlan(root, file, guard)
      : await (
          await import("../../adapters/src/m9-sqlserver-plan.js")
        ).inspectSqlServerFixturePlan(root, file, guard);
  await guard.verify();
  if (report.sourceSha256 !== saved.sha256)
    throw Error("ENGINE_CONFIG_CHANGED");
  if (current()) return { ...report, configSha256: saved.sha256 };
}

export type OnboardingWorkflow =
  | "database"
  | "demo"
  | "configureSource"
  | "manageCredential"
  | RelationalAction;

/** One explicit entry point for project, framework and source setup. */
export async function chooseOnboardingWorkflow(
  vscode: typeof VSCode,
  locale: Locale,
  current: () => boolean,
): Promise<OnboardingWorkflow | undefined> {
  const labels = {
    en: {
      prompt: "Choose project setup",
      database: "Database engine / synthetic fixture",
      native: "Native SQL discovery — Flyway, Prisma, Goose, golang-migrate",
      liquibase: "Liquibase local changelog — JSON, XML, YAML",
      phases: "Explicit up/down SQL exports — all seven frameworks",
      manifest: "Ordered SQL manifest — all seven frameworks",
      source: "Configure read-only metadata source (offline review)",
      credential: "Manage source credentials in SecretStorage",
      capabilities: "Review engine capabilities offline",
      demo: "Create a new synthetic demo project",
    },
    "es-AR": {
      prompt: "Elegí la configuración del proyecto",
      database: "Motor de base de datos / fixture sintética",
      native:
        "Descubrimiento SQL nativo — Flyway, Prisma, Goose, golang-migrate",
      liquibase: "Changelog local Liquibase — JSON, XML, YAML",
      phases: "Exportaciones SQL up/down explícitas — los siete frameworks",
      manifest: "Manifiesto SQL ordenado — los siete frameworks",
      source: "Configurar fuente de metadata de solo lectura (offline)",
      credential: "Gestionar credenciales de origen en SecretStorage",
      capabilities: "Revisar capacidades del motor sin conexión",
      demo: "Crear un proyecto de demostración sintética",
    },
    "pt-BR": {
      prompt: "Escolha a configuração do projeto",
      database: "Motor de banco de dados / fixture sintética",
      native: "Descoberta SQL nativa — Flyway, Prisma, Goose, golang-migrate",
      liquibase: "Changelog local Liquibase — JSON, XML, YAML",
      phases: "Exportações SQL up/down explícitas — os sete frameworks",
      manifest: "Manifesto SQL ordenado — os sete frameworks",
      source: "Configurar fonte de metadados somente leitura (offline)",
      credential: "Gerenciar credenciais da fonte no SecretStorage",
      capabilities: "Revisar recursos do motor sem conexão",
      demo: "Criar um projeto de demonstração sintética",
    },
  }[locale];
  if (!current()) return;
  const choices: { label: string; value: OnboardingWorkflow }[] = [
    { label: labels.database, value: "database" },
    { label: labels.native, value: "frameworkDiscover" },
    { label: labels.liquibase, value: "liquibaseTextManifest" },
    { label: labels.phases, value: "frameworkPhases" },
    { label: labels.manifest, value: "engineFrameworkSetup" },
    { label: labels.source, value: "configureSource" },
    { label: labels.credential, value: "manageCredential" },
    { label: labels.capabilities, value: "engineCapabilities" },
    { label: labels.demo, value: "demo" },
  ];
  const chosen = await vscode.window.showQuickPick(choices, {
    placeHolder: labels.prompt,
  });
  if (current()) return chosen?.value;
}
