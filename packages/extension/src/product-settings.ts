import type * as VSCode from "vscode";
import type { Locale } from "../../ui/src/i18n.js";
import { controlCopy } from "../../ui/src/product-controls.js";
import {
  previewArchiveRemoval,
  removeReviewArchive,
} from "../../adapters/src/archive-retention.js";

export async function setLanguagePreference(
  vscode: typeof VSCode,
  locale: Locale,
  current: () => boolean,
) {
  const t = controlCopy[locale];
  const options = [
    { label: t.automatic, value: "auto" },
    { label: "English", value: "en" },
    { label: "Español (Argentina)", value: "es-AR" },
    { label: "Português (Brasil)", value: "pt-BR" },
  ] as const;
  const choice = await vscode.window.showQuickPick([...options], {
    placeHolder: t.language,
  });
  if (!choice || !current()) return;
  await vscode.workspace
    .getConfiguration("persistivo")
    .update("language", choice.value, vscode.ConfigurationTarget.Global);
}
export async function reviewAndRemoveArchive(
  vscode: typeof VSCode,
  locale: Locale,
  root: string,
  current: () => boolean,
  reviewing: () => void,
) {
  const t = controlCopy[locale];
  const file = await vscode.window.showInputBox({
    prompt: t.source,
    value: "run-journal.json",
    ignoreFocusOut: true,
  });
  if (!file || !current()) return;
  const review = await previewArchiveRemoval(root, file);
  if (!current()) return;
  const document = await vscode.workspace.openTextDocument({
    language: "json",
    content: JSON.stringify(review, null, 2) + "\n",
  });
  if (!current()) return;
  await vscode.window.showTextDocument(document, {
    viewColumn: vscode.ViewColumn.Beside,
    preview: true,
  });
  if (!current()) return;
  reviewing();
  const approved = await vscode.window.showInputBox({
    prompt: t.approval,
    ignoreFocusOut: true,
  });
  if (!current() || approved !== review.approvalSha256) return;
  // No batch removal or automatic retention. Only the existing independently reproduced redacted archive is eligible.
  return removeReviewArchive(root, file, approved, current);
}
