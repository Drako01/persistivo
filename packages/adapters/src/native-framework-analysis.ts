import { parseNativeRevisions } from "../../core/src/native-revisions.js";
import { normalizeLiquibaseLedger } from "../../core/src/liquibase-ledger.js";
import { reviewNativeState } from "../../core/src/native-ledger-state.js";
import { parseLiquibaseChangelog } from "../../core/src/liquibase-native.js";
import {
  parseNativeSelection,
  compareMigrationVersions,
  normalizeNativeLedger,
  nativeVersion,
} from "../../core/src/native-framework.js";
import { parseFrameworkManifest } from "../../core/src/framework-manifest.js";
import { compareFrameworkLedger } from "../../core/src/framework-ledger.js";
import { limits } from "../../core/src/migrations.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import {
  checkedPath,
  analyzeFramework,
  verifyFrameworkInputs,
} from "./framework-analysis.js";
import { hash } from "./runtime-preflight.js";

export async function generateNativeManifest(
  root: string,
  file: string,
  liquibaseVersion?: string,
) {
  const { selected, verify } = await rootGuard(root);
  const raw = await readLocalJson(selected, file, 262144);
  const selection =
    liquibaseVersion !== undefined
      ? parseLiquibaseChangelog(raw.value, liquibaseVersion)
      : raw.value &&
          typeof raw.value === "object" &&
          "kind" in raw.value &&
          raw.value.kind === "native-revision-selection"
        ? parseNativeRevisions(raw.value)
        : parseNativeSelection(raw.value);
  let bytes = 0;
  const entries = [];
  for (const e of selection.entries) {
    await verify();
    const path = await checkedPath(selected, e.path);
    const contents = await readBounded(path, limits.bytes - bytes);
    bytes += contents.length;
    new TextDecoder("utf-8", { fatal: true }).decode(contents);
    await checkedPath(selected, e.path);
    entries.push({
      ...e,
      sha256: hash(contents),
      dependsOn: "dependsOn" in e ? e.dependsOn : [],
    });
  }
  const manifest = {
    schemaVersion: 1,
    kind: "framework-sql-export",
    framework: selection.framework,
    engine: "postgresql",
    version: selection.version,
    entries,
  };
  parseFrameworkManifest(manifest);
  for (const e of entries) {
    await verify();
    if (
      hash(
        await readBounded(await checkedPath(selected, e.path), limits.bytes),
      ) !== e.sha256
    )
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if (
    hash((await readLocalJson(selected, file, 262144)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  await verify();
  return manifest;
}
async function verifiedManifest(root: string, file: string) {
  const raw = await readLocalJson(root, file, 262144);
  const report = await analyzeFramework(root, file);
  if (hash(raw.bytes) !== report.inputSha256)
    throw Error("FRAMEWORK_MANIFEST_CHANGED");
  return {
    manifest: parseFrameworkManifest(raw.value),
    digest: report.inputSha256,
  };
}
export async function nativeVersionReview(
  root: string,
  before: string,
  after: string,
) {
  const guard = await rootGuard(root),
    a = await verifiedManifest(guard.selected, before),
    b = await verifiedManifest(guard.selected, after);
  await verifyFrameworkInputs(guard, before, a.digest, a.manifest.entries);
  await verifyFrameworkInputs(guard, after, b.digest, b.manifest.entries);
  return {
    ...compareMigrationVersions(a.manifest, b.manifest),
    beforeSha256: a.digest,
    afterSha256: b.digest,
  };
}
export async function nativeLedgerReview(
  root: string,
  file: string,
  ledgerFile: string,
) {
  const guard = await rootGuard(root),
    a = await verifiedManifest(guard.selected, file),
    raw = await readLocalJson(guard.selected, ledgerFile, 262144);
  const framework = a.manifest.framework;
  if (framework === "flyway" || framework === "prisma")
    for (const entry of a.manifest.entries)
      if (entry.id !== nativeVersion(framework, entry.path))
        throw Error("FRAMEWORK_NATIVE_IDENTITY");
  const ledger =
    a.manifest.framework === "liquibase"
      ? normalizeLiquibaseLedger(raw.value)
      : normalizeNativeLedger(raw.value, a.manifest);
  const review = compareFrameworkLedger(a.manifest, ledger);
  await verifyFrameworkInputs(guard, file, a.digest, a.manifest.entries);
  if (
    !(await readLocalJson(guard.selected, ledgerFile, 262144)).bytes.equals(
      raw.bytes,
    )
  )
    throw Error("FRAMEWORK_LEDGER_CHANGED");
  await guard.verify();
  return {
    ...review,
    manifestSha256: a.digest,
    ledgerSha256: hash(raw.bytes),
  };
}

export async function nativeStateReview(
  root: string,
  file: string,
  stateFile: string,
) {
  const guard = await rootGuard(root),
    a = await verifiedManifest(guard.selected, file),
    raw = await readLocalJson(guard.selected, stateFile, 262144);
  if (a.manifest.framework === "go-migrate")
    for (const entry of a.manifest.entries)
      if (entry.id !== nativeVersion("go-migrate", entry.path))
        throw Error("FRAMEWORK_NATIVE_IDENTITY");
  const review = reviewNativeState(a.manifest, raw.value);
  await verifyFrameworkInputs(guard, file, a.digest, a.manifest.entries);
  if (
    !(await readLocalJson(guard.selected, stateFile, 262144)).bytes.equals(
      raw.bytes,
    )
  )
    throw Error("FRAMEWORK_LEDGER_CHANGED");
  await guard.verify();
  return {
    ...review,
    manifestSha256: a.digest,
    stateSha256: hash(raw.bytes),
  };
}
