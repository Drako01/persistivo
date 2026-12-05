import type * as VSCode from "vscode";
import type { Locale } from "../../ui/src/i18n.js";
import {
  isProductEngineFamily,
  productEngineFamilies,
} from "../../core/src/product-engine-registry.js";
import { rootGuard } from "../../adapters/src/runtime-journal-store.js";
import {
  previewSyntheticDemo,
  publishSyntheticDemo,
} from "../../adapters/src/synthetic-demo-publication.js";
import { defaultVersions } from "./onboarding.js";

const copy = {
  en: {
    engine: "Synthetic demo engine",
    version: "Exact engine version",
    scenario: "Synthetic scenario",
    safe: "Expected successful migration",
    regressed: "Missing backfill (expected integrity failure)",
    confirm:
      "Create only this new synthetic demo folder? No database is started.",
    create: "Create demo",
  },
  "es-AR": {
    engine: "Motor de la demo sintética",
    version: "Versión exacta del motor",
    scenario: "Escenario sintético",
    safe: "Migración exitosa esperada",
    regressed: "Backfill omitido (fallo de integridad esperado)",
    confirm:
      "¿Crear solo esta nueva carpeta sintética? No inicia ninguna base.",
    create: "Crear demo",
  },
  "pt-BR": {
    engine: "Motor da demonstração sintética",
    version: "Versão exata do motor",
    scenario: "Cenário sintético",
    safe: "Migração bem-sucedida esperada",
    regressed: "Backfill ausente (falha de integridade esperada)",
    confirm:
      "Criar somente esta nova pasta sintética? Não inicia nenhum banco.",
    create: "Criar demo",
  },
} as const;
export async function onboardDemo(
  vscode: typeof VSCode,
  locale: Locale,
  root: string,
  current: () => boolean,
) {
  if (!current()) return;
  const guard = await rootGuard(root);
  const t = copy[locale];
  const engine = await vscode.window.showQuickPick(productEngineFamilies(), {
    placeHolder: t.engine,
  });
  if (!isProductEngineFamily(engine) || !current()) return;
  const version = await vscode.window.showInputBox({
    prompt: t.version,
    value:
      engine === "mongodb"
        ? "8.0.0"
        : engine === "sqlserver"
          ? "16.0.1000.6"
          : defaultVersions[engine],
    ignoreFocusOut: true,
  });
  if (!version || !current()) return;
  const scenario = await vscode.window.showQuickPick(
    [
      { label: t.safe, value: "safe" as const },
      { label: t.regressed, value: "regressed" as const },
    ],
    { placeHolder: t.scenario },
  );
  if (!scenario || !current()) return;
  const preview = await previewSyntheticDemo(
    root,
    engine,
    version,
    scenario.value,
    guard,
  );
  if (!current()) return;
  const doc = await vscode.workspace.openTextDocument({
    language: "json",
    content: JSON.stringify(preview, null, 2) + "\n",
  });
  if (!current()) return;
  await vscode.window.showTextDocument(doc, {
    viewColumn: vscode.ViewColumn.Beside,
    preview: true,
  });
  if (!current()) return;
  const approved = await vscode.window.showInformationMessage(
    t.confirm +
      " " +
      preview.directory +
      " · SHA-256 " +
      preview.approvalSha256,
    { modal: true },
    t.create,
  );
  if (!current() || approved !== t.create) return;
  return publishSyntheticDemo(
    root,
    engine,
    version,
    scenario.value,
    preview.approvalSha256,
    current,
    guard,
  );
}
