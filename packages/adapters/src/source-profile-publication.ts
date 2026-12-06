import { createHash, X509Certificate } from "node:crypto";
import { join } from "node:path";
import {
  exactRecord,
  sha256,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import { parseM9Source } from "../../core/src/m9-source-contract.js";
import { validateM9Certificate } from "./m9-source.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { parseSourceProfile, sourceIp } from "./postgres-source.js";
import { parseServerSource } from "./server-source.js";
import { saveNewReviewedConfiguration } from "./engine-config-publication.js";
import { localPath } from "./local-path.js";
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
  if (guard.selected !== localPath(root)) throw Error("SOURCE_ROOT_MISMATCH");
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
  const prepared = await prepareSourceProfile(root, draft, guard);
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

export type M9SourceDraft = {
  engine: "mongodb" | "sqlserver";
  version: string;
  ip: string;
  port: number;
  database: string;
  scope: string;
  role: string;
  certificateFile: string;
  clientSha256: string;
};
export async function prepareM9SourceProfile(
  root: string,
  draft: M9SourceDraft,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("SOURCE_ROOT_MISMATCH");
  await guard.verify();
  if (!/^[A-Za-z0-9_-]{1,80}\.pem$/.test(draft.certificateFile))
    throw Error("M9_SOURCE_PROFILE");
  const path = join(guard.selected, draft.certificateFile);
  const bytes = await readBounded(path, 65536);
  const certificateSha256 = createHash("sha256").update(bytes).digest("hex");
  const profile = parseM9Source({
    schemaVersion: 1,
    kind: "persistivo-m9-metadata-source",
    ...draft,
    certificateSha256,
  });
  sourceIp(profile.ip);
  validateM9Certificate(bytes, profile);
  const verify = async () => {
    await guard.verify();
    const current = await readBounded(path, 65536);
    if (
      createHash("sha256").update(current).digest("hex") !== certificateSha256
    )
      throw Error("M9_SOURCE_CERTIFICATE_CHANGED");
    validateM9Certificate(current, profile);
    await guard.verify();
  };
  await verify();
  return { profile, file: "m9-source.json" as const, verify };
}

function parseSourceDraft(input: unknown): SourceDraft | M9SourceDraft {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("SOURCE_DRAFT_INVALID");
  const engine = (input as Record<string, unknown>).engine;
  const m9 = engine === "mongodb" || engine === "sqlserver";
  const keys = [
    "schemaVersion",
    "kind",
    "engine",
    "version",
    "ip",
    "port",
    "scope",
    "role",
    "clientSha256",
    ...(m9 ? ["database", "certificateFile"] : ["host", "caFile"]),
    ...(engine === "postgresql" ? ["database"] : []),
  ];
  const r = exactRecord(input, keys);
  if (r.schemaVersion !== 1 || r.kind !== "persistivo-source-draft")
    throw Error("SOURCE_DRAFT_INVALID");
  const string = (key: string) => {
    const v = r[key];
    if (typeof v !== "string" || !v.length || v.length > 253)
      throw Error("SOURCE_DRAFT_INVALID");
    return v;
  };
  const common = {
    version: string("version"),
    ip: string("ip"),
    port: boundedInteger(r.port, 1, 65535),
    scope: string("scope"),
    role: string("role"),
    clientSha256: sha256(r.clientSha256),
  };
  if (engine === "mongodb" || engine === "sqlserver")
    return {
      ...common,
      engine,
      database: string("database"),
      certificateFile: string("certificateFile"),
    };
  if (engine !== "postgresql" && engine !== "mysql" && engine !== "mariadb")
    throw Error("SOURCE_DRAFT_INVALID");
  return {
    ...common,
    engine,
    host: string("host"),
    caFile: string("caFile"),
    ...(engine === "postgresql" ? { database: string("database") } : {}),
  };
}

const digest = (value: Buffer | string) =>
  createHash("sha256").update(value).digest("hex");

/** Offline profile draft review. The explicit input file contains no credentials. */
async function readSourceDraftReview(
  root: string,
  file: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("SOURCE_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, file, 16384);
  const draft = parseSourceDraft(raw.value);
  const prepared =
    "certificateFile" in draft
      ? await prepareM9SourceProfile(root, draft, guard)
      : await prepareSourceProfile(root, draft, guard);
  const draftSha256 = digest(raw.bytes);
  const profileSha256 = digest(
    JSON.stringify(prepared.profile, null, 2) + "\n",
  );
  const approvalSha256 = digest(
    JSON.stringify({
      action: "create-source-profile",
      workspaceSha256: guard.identitySha256,
      draftSha256,
      profileSha256,
      file: prepared.file,
    }),
  );
  const verify = async () => {
    await guard.verify();
    if (
      digest((await readLocalJson(guard.selected, file, 16384)).bytes) !==
      draftSha256
    )
      throw Error("SOURCE_CHANGED");
    await prepared.verify();
    await guard.verify();
  };
  await verify();
  return {
    preview: {
      kind: "source-profile-preview",
      engine: draft.engine,
      version: draft.version,
      file: prepared.file,
      draftSha256,
      profileSha256,
      approvalSha256,
      metadataOnly: true,
      executable: false,
      release: "INCONCLUSIVE",
    },
    prepared,
    verify,
    guard,
  };
}

export async function previewSourceDraft(root: string, file: string) {
  return (await readSourceDraftReview(root, file)).preview;
}
export async function publishSourceDraft(
  root: string,
  file: string,
  approval: unknown,
  current: () => boolean = () => true,
) {
  const approved = sha256(approval);
  if (!current()) throw Error("SOURCE_PROFILE_CANCELLED");
  const review = await readSourceDraftReview(root, file);
  if (review.preview.approvalSha256 !== approved) throw Error("SOURCE_CHANGED");
  const saved = await saveNewReviewedConfiguration(
    root,
    review.prepared.file,
    review.prepared.profile,
    current,
    review.guard,
    review.verify,
  );
  return { ...review.preview, ...saved };
}
