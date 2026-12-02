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
const hash = (v: Buffer) => createHash("sha256").update(v).digest("hex");
export async function credentialProfile(root: string, file: string) {
  const guard = await rootGuard(root),
    raw = await readLocalJson(guard.selected, file, 8192),
    digest = hash(raw.bytes);
  const kind =
    raw.value && typeof raw.value === "object" && "kind" in raw.value
      ? raw.value.kind
      : undefined;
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
