import { createHash } from "node:crypto";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import {
  parseSourceProfile,
  postgresCredentialKey,
  sourcePasswordLine,
} from "./postgres-source.js";
import {
  parseServerSource,
  serverCredentialKey,
  serverSourceOptions,
} from "./server-source.js";
import { localPath } from "./local-path.js";
const hash = (v: Buffer) => createHash("sha256").update(v).digest("hex");
export async function credentialProfile(
  root: string,
  file: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("SOURCE_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, file, 8192),
    digest = hash(raw.bytes);
  const kind =
    raw.value && typeof raw.value === "object" && "kind" in raw.value
      ? raw.value.kind
      : undefined;
  if (kind === "persistivo-m9-metadata-source") {
    const { parseM9Source, m9SourcePassword } = await import(
      "../../core/src/m9-source-contract.js"
    );
    const { m9CredentialKey } = await import("./m9-source.js");
    const { sourceIp } = await import("./postgres-source.js");
    const p = parseM9Source(raw.value);
    sourceIp(p.ip);
    const verify = async () => {
      await guard.verify();
      if (
        hash((await readLocalJson(guard.selected, file, 8192)).bytes) !== digest
      )
        throw Error("SOURCE_CHANGED");
      await guard.verify();
    };
    await verify();
    return {
      engine: p.engine,
      key: m9CredentialKey(guard.selected, p),
      digest,
      validatePassword: m9SourcePassword,
      verify,
    };
  }
  const p =
    kind === "postgresql-metadata-source"
      ? parseSourceProfile(raw.value)
      : parseServerSource(raw.value);
  const key =
    "engine" in p
      ? serverCredentialKey(guard.selected, p)
      : postgresCredentialKey(guard.selected, p);
  const engine = "engine" in p ? p.engine : "postgresql";
  const validatePassword = (value: string) => {
    if ("engine" in p) serverSourceOptions(p, value);
    else sourcePasswordLine(p, value);
  };
  const verify = async () => {
    await guard.verify();
    if (
      hash((await readLocalJson(guard.selected, file, 8192)).bytes) !== digest
    )
      throw Error("SOURCE_CHANGED");
    await guard.verify();
  };
  await verify();
  return { engine, key, digest, validatePassword, verify };
}
