import { join } from "node:path";
import { realpath } from "node:fs/promises";
import { parseLiquibaseText } from "../../core/src/liquibase-text.js";
import { limits } from "../../core/src/migrations.js";
import { parseFrameworkManifest } from "../../core/src/framework-manifest.js";
import { rootGuard } from "./runtime-journal-store.js";
import { checkedPath } from "./framework-analysis.js";
import { readBounded } from "./local-file.js";
import { hash } from "./runtime-preflight.js";

export async function liquibaseTextManifest(root: string, filename: string, version: string) {
  if (!/^[A-Za-z0-9_-]{1,80}\.(xml|yaml|yml)$/.test(filename)) throw Error("LIQUIBASE_TEXT_PATH");
  const guard = await rootGuard(root);
  const file = join(guard.selected, filename);
  if (await realpath(file) !== file) throw Error("LIQUIBASE_TEXT_PATH");
  const raw = await readBounded(file, 262144);
  const selection = parseLiquibaseText(new TextDecoder("utf-8", { fatal: true }).decode(raw), filename.endsWith(".xml") ? "xml" : "yaml", version);
  const entries = [];
  let totalBytes = raw.length;
  for (const entry of selection.entries) {
    await guard.verify();
    const bytes = await readBounded(await checkedPath(guard.selected, entry.path), limits.bytes - totalBytes);
    totalBytes += bytes.length;
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    entries.push({ ...entry, dependsOn: [], sha256: hash(bytes) });
  }
  const manifest = { schemaVersion: 1, kind: "framework-sql-export", framework: "liquibase",
    engine: "postgresql", version: selection.version, entries };
  parseFrameworkManifest(manifest);
  for (const entry of entries) {
    await guard.verify();
    if (hash(await readBounded(await checkedPath(guard.selected, entry.path), limits.bytes)) !== entry.sha256)
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if (!(await readBounded(file, 262144)).equals(raw)) throw Error("FRAMEWORK_SELECTION_CHANGED");
  await guard.verify();
  return manifest;
}
