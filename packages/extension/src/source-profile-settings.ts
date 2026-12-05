import { createHash } from "node:crypto";
import type * as VSCode from "vscode";
import type { Locale } from "../../ui/src/i18n.js";
import { sourceProfileCopy } from "../../ui/src/source-profile-copy.js";
import {
  prepareSourceProfile,
  publishSourceProfile,
  type SourceDraft,
} from "../../adapters/src/source-profile-publication.js";
import { rootGuard } from "../../adapters/src/runtime-journal-store.js";
import { defaultVersions } from "./onboarding.js";
export async function configureSource(
  vscode: typeof VSCode,
  locale: Locale,
  root: string,
  current: () => boolean,
) {
  if (!current()) return;
  const guard = await rootGuard(root);
  const t = sourceProfileCopy[locale];
  const engine = await vscode.window.showQuickPick(
    ["postgresql", "mysql", "mariadb", "sqlserver", "mongodb"],
    { placeHolder: t.engine },
  );
  if (engine === "sqlserver" || engine === "mongodb")
    return configureM9Source(vscode, locale, root, current, engine, guard);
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
  const prepared = await prepareSourceProfile(root, draft, guard),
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
  await prepared.verify();
  const saved = await publishSourceProfile(root, draft, digest, current, guard);
  return { engine, version, digest: saved.sha256, created: true };
}

async function configureM9Source(
  vscode: typeof VSCode,
  locale: Locale,
  root: string,
  current: () => boolean,
  engine: "sqlserver" | "mongodb",
  guard: Awaited<ReturnType<typeof rootGuard>>,
) {
  const t = sourceProfileCopy[locale];
  const copy = {
    en: {
      database: "Database",
      scope: "SQL Server schema",
      certificate:
        "PEM certificate filename (MongoDB CA; SQL Server exact server certificate)",
    },
    "es-AR": {
      database: "Base de datos",
      scope: "Esquema SQL Server",
      certificate:
        "Archivo PEM (CA MongoDB; certificado exacto del servidor SQL Server)",
    },
    "pt-BR": {
      database: "Banco de dados",
      scope: "Esquema SQL Server",
      certificate:
        "Arquivo PEM (CA MongoDB; certificado exato do servidor SQL Server)",
    },
  }[locale];
  const ask = async (prompt: string, value = "") => {
    if (!current()) return;
    const answer = await vscode.window.showInputBox({
      prompt,
      value,
      ignoreFocusOut: true,
    });
    return current() && answer?.trim() ? answer.trim() : undefined;
  };
  const version = await ask(
      t.version,
      engine === "mongodb" ? "8.0.0" : "16.0.1000.6",
    ),
    ip = await ask(t.ip),
    port = await ask(t.port, engine === "mongodb" ? "27017" : "1433");
  const database = await ask(copy.database),
    scope = engine === "mongodb" ? database : await ask(copy.scope, "dbo"),
    role = await ask(t.role);
  const certificateFile = await ask(copy.certificate, "root.pem"),
    clientSha256 = await ask(t.client);
  if (
    !version ||
    !ip ||
    !port ||
    !database ||
    !scope ||
    !role ||
    !certificateFile ||
    !clientSha256 ||
    !current()
  )
    return;
  if (
    !/^\d{1,5}$/.test(port) ||
    !/^[A-Za-z0-9_-]{1,80}\.pem$/.test(certificateFile)
  )
    throw Error("M9_SOURCE_PROFILE");
  const { readBounded } = await import("../../adapters/src/local-file.js");
  const { join } = await import("node:path");
  await guard.verify();
  const certificatePath = join(guard.selected, certificateFile);
  const bytes = await readBounded(certificatePath, 65536);
  const profile = (
    await import("../../core/src/m9-source-contract.js")
  ).parseM9Source({
    schemaVersion: 1,
    kind: "persistivo-m9-metadata-source",
    engine,
    version,
    ip,
    port: Number(port),
    database,
    scope,
    role,
    certificateFile,
    certificateSha256: createHash("sha256").update(bytes).digest("hex"),
    clientSha256,
  });
  (await import("../../adapters/src/postgres-source.js")).sourceIp(ip);
  (await import("../../adapters/src/m9-source.js")).validateM9Certificate(
    bytes,
    profile,
  );
  const content = JSON.stringify(profile, null, 2) + "\n",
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
    t.confirm + " m9-source.json · SHA-256 " + digest,
    { modal: true },
    t.create,
  );
  if (!current()) return;
  if (answer !== t.create) return { engine, version, digest, created: false };
  const verifyCertificate = async () => {
    await guard.verify();
    if (
      createHash("sha256")
        .update(await readBounded(certificatePath, 65536))
        .digest("hex") !== profile.certificateSha256
    )
      throw Error("M9_SOURCE_CERTIFICATE_CHANGED");
    await guard.verify();
  };
  await verifyCertificate();
  const saved = await (
    await import("../../adapters/src/engine-config-publication.js")
  ).saveNewReviewedConfiguration(
    root,
    "m9-source.json",
    profile,
    current,
    guard,
    verifyCertificate,
  );
  return { engine, version, digest: saved.sha256, created: true };
}
