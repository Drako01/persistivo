import { join, resolve } from "node:path";
import { lstat, realpath } from "node:fs/promises";
import { parseLiquibaseText } from "../../core/src/liquibase-text.js";
import { parseLiquibaseChangelog } from "../../core/src/liquibase-native.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { limits } from "../../core/src/migrations.js";
import { sqlPath } from "../../core/src/framework-manifest.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import { describeProductEngine } from "../../core/src/product-engine-registry.js";
import { parseEngineFramework } from "./engine-framework.js";
import { rootGuard } from "./runtime-journal-store.js";
import { checkedPath } from "./framework-analysis.js";
import { readBounded } from "./local-file.js";
import { hash } from "./runtime-preflight.js";

async function changelogPath(root: string, filename: string) {
  if (!/\.(xml|yaml|yml|json)$/.test(filename))
    throw Error("LIQUIBASE_TEXT_PATH");
  sqlPath(filename.replace(/\.(xml|yaml|yml|json)$/, ".sql"));
  const segments = filename.split("/");
  let path = root;
  for (const [i, part] of segments.entries()) {
    path = join(path, part);
    const stat = await lstat(path);
    if (
      stat.isSymbolicLink() ||
      (await realpath(path)) !== path ||
      (i === segments.length - 1 ? !stat.isFile() : !stat.isDirectory())
    )
      throw Error("LIQUIBASE_TEXT_PATH");
  }
  return path;
}

export async function inspectLiquibaseText(
  root: string,
  filename: string,
  version: string,
  engine: unknown = "postgresql",
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const profile =
    engine === "sqlserver"
      ? describeProductEngine(engine, version)
      : resolveEngine(engine).describe(version);
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== resolve(root)) throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const file = await changelogPath(guard.selected, filename);
  const raw = await readBounded(file, 262144);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  const selection = filename.endsWith(".json")
    ? parseLiquibaseChangelog(parseStrictJson(text), version, profile.family)
    : parseLiquibaseText(
        text,
        filename.endsWith(".xml") ? "xml" : "yaml",
        version,
        profile.family,
      );
  const prefix = filename.includes("/")
    ? filename.slice(0, filename.lastIndexOf("/") + 1)
    : "";
  const entries = [];
  let totalBytes = raw.length;
  for (const entry of selection.entries) {
    await guard.verify();
    const path = sqlPath(prefix + entry.path);
    const bytes = await readBounded(
      await checkedPath(guard.selected, path),
      limits.bytes - totalBytes,
    );
    totalBytes += bytes.length;
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    entries.push({ ...entry, path, dependsOn: [], sha256: hash(bytes) });
  }
  // SQL Server uses the existing phase workbench: a changelog declares
  // forward SQL only and cannot establish an inverse or execution authority.
  const manifest =
    profile.family === "sqlserver"
      ? {
          schemaVersion: 2,
          kind: "framework-phase-selection",
          framework: "liquibase",
          engine: profile.family,
          version: selection.version,
          entries: entries.map((e) => ({
            id: e.id,
            up: e.path,
            down: null,
            dependsOn: e.dependsOn,
            nativeCombined: false,
            upSha256: e.sha256,
            downSha256: null,
          })),
        }
      : {
          schemaVersion: 1,
          kind: "framework-sql-export",
          framework: "liquibase",
          engine: profile.family,
          version: selection.version,
          entries,
        };
  if (profile.family === "sqlserver") {
    const { parseFrameworkPhaseSelection } = await import(
      "./framework-phase-review.js"
    );
    parseFrameworkPhaseSelection(manifest);
  } else parseEngineFramework(manifest);
  for (const entry of entries) {
    await guard.verify();
    if (
      hash(
        await readBounded(
          await checkedPath(guard.selected, entry.path),
          limits.bytes,
        ),
      ) !== entry.sha256
    )
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if (
    !(
      await readBounded(await changelogPath(guard.selected, filename), 262144)
    ).equals(raw)
  )
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  await guard.verify();
  return {
    manifest,
    selectionSha256: hash(raw),
    manifestSha256: hash(JSON.stringify(manifest)),
    executable: false as const,
  };
}

export async function liquibaseTextManifest(
  root: string,
  filename: string,
  version: string,
  engine: unknown = "postgresql",
) {
  return (await inspectLiquibaseText(root, filename, version, engine)).manifest;
}
