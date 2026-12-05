import { createHash, X509Certificate } from "node:crypto";
import { join, resolve } from "node:path";
import { readBounded } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { parseSourceProfile } from "./postgres-source.js";
import { parseServerSource } from "./server-source.js";
import { saveNewReviewedConfiguration } from "./engine-config-publication.js";
export type SourceDraft = {
  engine: "postgresql" | "mysql" | "mariadb";
  version: string;
  host: string;
  ip: string;
  port: number;
  database?: string;
  scope: string;
  role: string;
  caFile: string;
  clientSha256: string;
};
export async function prepareSourceProfile(
  root: string,
  draft: SourceDraft,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== resolve(root)) throw Error("SOURCE_ROOT_MISMATCH");
  await guard.verify();
  if (!/^[A-Za-z0-9_-]{1,80}\.pem$/.test(draft.caFile))
    throw Error("INVALID_SOURCE_CA");
  const ca = await readBounded(join(guard.selected, draft.caFile), 65536),
    pem = new TextDecoder("utf-8", { fatal: true }).decode(ca);
  const certs = pem.match(
    /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
  );
  if (
    !certs?.length ||
    certs.length > 16 ||
    pem
      .replace(
        /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
        "",
      )
      .trim() ||
    certs.some((c) => !new X509Certificate(c).ca)
  )
    throw Error("INVALID_SOURCE_CA");
  const caSha256 = createHash("sha256").update(ca).digest("hex");
  const common = {
    schemaVersion: 1,
    version: draft.version,
    host: draft.host,
    ip: draft.ip,
    port: draft.port,
    scope: draft.scope,
    role: draft.role,
    caFile: draft.caFile,
    caSha256,
    clientSha256: draft.clientSha256,
  };
  const profile =
    draft.engine === "postgresql"
      ? {
          ...common,
          kind: "postgresql-metadata-source",
          database: draft.database,
        }
      : { ...common, kind: "relational-metadata-source", engine: draft.engine };
  if (draft.engine === "postgresql") parseSourceProfile(profile);
  else parseServerSource(profile);
  await guard.verify();
  const file =
    draft.engine === "postgresql"
      ? ("postgres-source.json" as const)
      : ("server-source.json" as const);
  const verify = async () => {
    await guard.verify();
    const bytes = await readBounded(join(guard.selected, draft.caFile), 65536);
    if (createHash("sha256").update(bytes).digest("hex") !== caSha256)
      throw Error("SOURCE_CHANGED");
    await guard.verify();
  };
  return { profile, file, verify, caSha256 };
}
export async function publishSourceProfile(
  root: string,
  draft: SourceDraft,
  expectedSha256: string,
  current: () => boolean,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  const prepared = await prepareSourceProfile(guard.selected, draft, guard);
  if (
    createHash("sha256")
      .update(JSON.stringify(prepared.profile, null, 2) + "\n")
      .digest("hex") !== expectedSha256
  )
    throw Error("SOURCE_CHANGED");
  await prepared.verify();
  if (!current()) throw Error("SOURCE_PROFILE_CANCELLED");
  return saveNewReviewedConfiguration(
    root,
    prepared.file,
    prepared.profile,
    current,
    guard,
    prepared.verify,
  );
}
