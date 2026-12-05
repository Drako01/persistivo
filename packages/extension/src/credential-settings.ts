import type * as VSCode from "vscode";
import type { Locale } from "../../ui/src/i18n.js";
import { credentialProfile } from "../../adapters/src/source-credential-profile.js";
import { rootGuard } from "../../adapters/src/runtime-journal-store.js";
import { credentialCopy } from "../../ui/src/credential-copy.js";
export async function manageSourceCredential(
  vscode: typeof VSCode,
  context: VSCode.ExtensionContext,
  locale: Locale,
  root: string,
  current: () => boolean,
) {
  if (!current()) return;
  const guard = await rootGuard(root);
  const t = credentialCopy[locale],
    file = await vscode.window.showInputBox({
      prompt: t.profile,
      value: "postgres-source.json",
      ignoreFocusOut: true,
    });
  if (!file || !current()) return;
  const profile = await credentialProfile(root, file, guard);
  if (!current()) return;
  const existing = (await context.secrets.get(profile.key)) !== undefined;
  if (!current()) return;
  const choice = await vscode.window.showQuickPick(
    [
      { label: t.replace, value: "replace" },
      { label: t.forget, value: "forget" },
    ],
    { placeHolder: t.title },
  );
  if (!choice || !current()) return;
  const password =
    choice.value === "replace"
      ? await vscode.window.showInputBox({
          prompt: t.password,
          password: true,
          ignoreFocusOut: true,
        })
      : undefined;
  if (!current() || (choice.value === "replace" && !password)) return;
  if (password) profile.validatePassword(password);
  const answer = await vscode.window.showInformationMessage(
    t.confirm + " · " + profile.engine + " · SHA-256 " + profile.digest,
    { modal: true },
    t.yes,
  );
  if (!current() || answer !== t.yes) return;
  await profile.verify();
  if (!current()) return;
  if (choice.value === "replace" && password)
    await context.secrets.store(profile.key, password);
  else if (choice.value === "forget") await context.secrets.delete(profile.key);
  else return;
  return {
    engine: profile.engine,
    existing,
    stored: choice.value === "replace",
    removed: choice.value === "forget",
  };
}
