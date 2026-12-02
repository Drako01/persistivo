import { createHash } from "node:crypto";
import type * as VSCode from "vscode";
import type { Locale } from "../../ui/src/i18n.js";
import { sourceProfileCopy } from "../../ui/src/source-profile-copy.js";
import {
  prepareSourceProfile,
  publishSourceProfile,
  type SourceDraft,
} from "../../adapters/src/source-profile-publication.js";
import { defaultVersions } from "./onboarding.js";
export async function configureSource(
  vscode: typeof VSCode,
  locale: Locale,
  root: string,
  current: () => boolean,
) {
  const t = sourceProfileCopy[locale];
  const engine = await vscode.window.showQuickPick(
    ["postgresql", "mysql", "mariadb"],
    { placeHolder: t.engine },
  );
  if (
    !current() ||
    (engine !== "postgresql" && engine !== "mysql" && engine !== "mariadb")
  )
    return;
  const ask = async (prompt: string, value = "") => {
    if (!current()) return;
    const answer = await vscode.window.showInputBox({
      prompt,
      value,
      ignoreFocusOut: true,
    });
    return current() && answer?.trim() ? answer.trim() : undefined;
  };
  const version = await ask(t.version, defaultVersions[engine]);
  if (!version) return;
  const host = await ask(t.host);
  if (!host) return;
  const ip = await ask(t.ip);
  if (!ip) return;
  const portText = await ask(t.port, engine === "postgresql" ? "5432" : "3306");
  if (!portText) return;
  if (!/^\d{1,5}$/.test(portText)) throw Error("INVALID_SOURCE_PORT");
  const database = engine === "postgresql" ? await ask(t.database) : undefined;
  if (engine === "postgresql" && !database) return;
  const scope = await ask(t.scope, engine === "postgresql" ? "public" : "");
  if (!scope) return;
  const role = await ask(t.role);
  if (!role) return;
  const caFile = await ask(t.ca, "root.pem");
  if (!caFile) return;
  const clientSha256 = await ask(t.client);
  if (!clientSha256) return;
  const draft: SourceDraft = {
    engine,
    version,
    host,
    ip,
    port: Number(portText),
    database,
    scope,
    role,
    caFile,
    clientSha256,
  };
  const prepared = await prepareSourceProfile(root, draft),
    content = JSON.stringify(prepared.profile, null, 2) + "\n",
    digest = createHash("sha256").update(content).digest("hex");
  if (!current()) return;
  const doc = await vscode.workspace.openTextDocument({
    language: "json",
    content,
  });
  if (!current()) return;
  await vscode.window.showTextDocument(doc, {
    viewColumn: vscode.ViewColumn.Beside,
    preview: true,
  });
  if (!current()) return;
  const answer = await vscode.window.showInformationMessage(
    t.confirm + " " + prepared.file + " · SHA-256 " + digest,
    { modal: true },
    t.create,
  );
  if (!current()) return;
  if (answer !== t.create) return { engine, version, digest, created: false };
  const saved = await publishSourceProfile(root, draft, digest, current);
  return { engine, version, digest: saved.sha256, created: true };
}
