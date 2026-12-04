import type * as VSCode from "vscode";
import type { Locale } from "../../ui/src/i18n.js";
import type { FindingTarget } from "../../adapters/src/finding-targets.js";
import { readM5Selection } from "../../adapters/src/m5-selection.js";
import { compareM5ArchivedBaseline } from "../../adapters/src/m5-baseline.js";
import {
  compareM5Reports,
  formatM5Report,
} from "../../core/src/m5-evidence.js";
import {
  previewM5Archive,
  storeM5Archive,
  m5History,
  previewM5ArchiveRemoval,
  removeM5Archive,
} from "../../adapters/src/m5-history.js";
import {
  previewM5Export,
  storeM5Export,
  previewM5ExportRemoval,
  removeM5Export,
} from "../../adapters/src/m5-export.js";
import { m5RunHistory } from "../../adapters/src/m5-run-history.js";
import {
  reviewM5RelationalRun,
  readM5Report,
} from "../../adapters/src/m5-evidence-review.js";
import { reviewM5Policy } from "../../adapters/src/m5-policy-review.js";
const copy = {
  en: {
    review: "Review a selection",
    compare: "Compare selected evidence",
    archiveCompare: "Compare against archived baseline",
    history: "Archive history",
    journals: "Run and journal history",
    policy: "Review local policy",
    remove: "Remove reproducible export",
    selection: "Evidence selection JSON",
    baseline: "Baseline selection JSON",
    digest: "Exact expected SHA-256",
    prefix: "Optional digest or run prefix",
    approval: "Type the exact approval SHA-256",
    run: "Relational run ID",
    format: "Output format",
    save: "Save immutable export",
    preview: "Preview only",
    operation: "M5 operation",
  },
  "es-AR": {
    review: "Revisar una selección",
    compare: "Comparar evidencia seleccionada",
    archiveCompare: "Comparar contra baseline archivado",
    history: "Historial de archivos",
    journals: "Historial de ejecuciones y journals",
    policy: "Revisar política local",
    remove: "Retirar exportación reproducible",
    selection: "JSON de selección de evidencia",
    baseline: "JSON de selección de referencia",
    digest: "SHA-256 exacto esperado",
    prefix: "Prefijo opcional de digest o ejecución",
    approval: "Escribí el SHA-256 exacto de aprobación",
    run: "ID de ejecución relacional",
    format: "Formato de salida",
    save: "Guardar exportación inmutable",
    preview: "Solo previsualizar",
    operation: "Operación M5",
  },
  "pt-BR": {
    review: "Revisar uma seleção",
    compare: "Comparar evidências selecionadas",
    archiveCompare: "Comparar com baseline arquivado",
    history: "Histórico de arquivos",
    journals: "Histórico de execuções e journals",
    policy: "Revisar política local",
    remove: "Remover exportação reproduzível",
    selection: "JSON de seleção de evidência",
    baseline: "JSON de seleção de referência",
    digest: "SHA-256 exato esperado",
    prefix: "Prefixo opcional de digest ou execução",
    approval: "Digite o SHA-256 exato de aprovação",
    run: "ID da execução relacional",
    format: "Formato de saída",
    save: "Salvar exportação imutável",
    preview: "Somente visualizar",
    operation: "Operação M5",
  },
} as const;
export async function m5Command(
  vscode: typeof VSCode,
  locale: Locale,
  root: string,
  current: () => boolean,
  publish?: (
    value: unknown,
    targets?: readonly (FindingTarget | null)[],
  ) => void,
) {
  const t = copy[locale];
  const ask = (prompt: string, value = "") =>
    current()
      ? vscode.window.showInputBox({ prompt, value, ignoreFocusOut: true })
      : undefined;
  const choose = async <T extends string>(
    items: readonly T[],
    placeHolder: string,
  ): Promise<T | undefined> => {
    if (!current()) return undefined;
    const selected = await vscode.window.showQuickPick(items, { placeHolder });
    if (!current()) return undefined;
    return items.find((item) => item === selected);
  };
  const showText = async (content: string, language = "json") => {
    if (!current()) return;
    const doc = await vscode.workspace.openTextDocument({ language, content });
    if (current())
      await vscode.window.showTextDocument(doc, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: true,
      });
  };
  const show = async (
    value: unknown,
    targets?: readonly (FindingTarget | null)[],
  ) => {
    if (!current()) return;
    publish?.(value, targets);
    await showText(JSON.stringify(value, null, 2) + "\n");
  };
  const action = await choose(
    [
      t.review,
      t.compare,
      t.archiveCompare,
      t.history,
      t.journals,
      t.policy,
      t.remove,
    ],
    t.operation,
  );
  if (!action || !current()) return;
  if (action === t.policy) {
    const file = await ask(t.selection, "m5-policy.json");
    if (file && current()) await show(await reviewM5Policy(root, file));
    return;
  }
  if (action === t.journals) {
    const prefix = await ask(t.prefix);
    if (prefix === undefined || !current()) return;
    const history = await m5RunHistory(root, prefix || undefined);
    await show(history);
    const chosen = await choose(
      history.rows.filter((r) => r.status === "REVIEWED").map((r) => r.runId),
      t.run,
    );
    if (!chosen || !current()) return;
    const report = await reviewM5RelationalRun(root, chosen);
    if (current()) await show(report, []);
    return;
  }
  if (action === t.history) {
    const prefix = await ask(t.prefix);
    if (prefix === undefined || !current()) return;
    const history = await m5History(root, prefix || undefined);
    await show(history);
    const selected = await choose(
      history.rows.filter((r) => r.status === "VALID").map((r) => r.digest),
      t.digest,
    );
    if (!selected || !current()) return;
    const report = await readM5Report(root, "m5-report-" + selected + ".json");
    if (report.sha256 === selected && current()) await show(report, []);
    return;
  }
  if (action === t.remove) {
    const id = await ask(t.selection, "m5-selection.json");
    if (!id || !current()) return;
    const format = await choose(
      ["json", "markdown", "junit"] as const,
      t.format,
    );
    if (!format || !current()) return;
    const preview =
      format === "json"
        ? await previewM5ArchiveRemoval(root, id, true)
        : await previewM5ExportRemoval(root, id, format, true);
    await showText(JSON.stringify(preview, null, 2) + "\n");
    const approved = await ask(t.approval);
    if (approved !== preview.approvalSha256 || !current()) return;
    const result =
      format === "json"
        ? await removeM5Archive(root, id, approved, current, true)
        : await removeM5Export(root, id, format, approved, current, true);
    await showText(JSON.stringify(result, null, 2) + "\n");
    return;
  }
  const file = await ask(t.selection, "m5-selection.json");
  if (!file || !current()) return;
  if (action === t.archiveCompare) {
    const prefix = await ask(t.prefix);
    if (prefix === undefined || !current()) return;
    const history = await m5History(root, prefix || undefined);
    const digest = await choose(
      history.rows.filter((r) => r.status === "VALID").map((r) => r.digest),
      t.digest,
    );
    if (!digest || !current()) return;
    const confirmed = await ask(t.digest, digest);
    if (confirmed !== digest || !current()) return;
    let links: readonly (FindingTarget | null)[] = [];
    const result = await compareM5ArchivedBaseline(root, file, digest, (v) => {
      links = v;
    });
    if (current()) await show(result, links);
    return;
  }
  let targets: readonly (FindingTarget | null)[] = [];
  const selected = await readM5Selection(root, file, (v) => {
    targets = v;
  });
  if (!current()) return;
  if (action === t.compare) {
    const baseline = await ask(t.baseline, "m5-baseline.json");
    const expected = baseline ? await ask(t.digest) : undefined;
    if (!baseline || !expected || !current()) return;
    const before = await readM5Selection(root, baseline);
    const comparison = compareM5Reports(before, selected, expected);
    if (
      (await readM5Selection(root, file)).sha256 !== selected.sha256 ||
      (await readM5Selection(root, baseline)).sha256 !== before.sha256
    )
      throw Error("M5_SELECTION_CHANGED");
    const byId = new Map(
      selected.report.findings.map((f, i) => [
        f.identitySha256,
        targets[i] ?? null,
      ]),
    );
    if (current())
      await show(
        comparison,
        comparison.findingChanges.map((f) =>
          f.currentIdentitySha256
            ? (byId.get(f.currentIdentitySha256) ?? null)
            : null,
        ),
      );
    return;
  }
  if (action !== t.review) return;
  await show(selected, targets);
  const format = await choose(["json", "markdown", "junit"] as const, t.format);
  if (!format || !current()) return;
  const intent = await choose([t.preview, t.save], t.operation);
  if (!intent || !current()) return;
  if (intent === t.preview) {
    await showText(
      formatM5Report(selected, format),
      format === "junit" ? "xml" : format,
    );
    return;
  }
  const preview =
    format === "json"
      ? await previewM5Archive(root, selected)
      : await previewM5Export(root, selected, format);
  await showText(JSON.stringify(preview, null, 2) + "\n");
  const approved = await ask(t.approval);
  if (approved !== preview.approvalSha256 || !current()) return;
  const latest = await readM5Selection(root, file);
  if (latest.sha256 !== selected.sha256) throw Error("M5_SELECTION_CHANGED");
  if (!current()) return;
  const result =
    format === "json"
      ? await storeM5Archive(root, latest, approved, current)
      : await storeM5Export(root, latest, format, approved, current);
  await showText(JSON.stringify(result, null, 2) + "\n");
}
