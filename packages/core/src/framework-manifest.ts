import { exactRecord, boundedInteger, sha256 } from "./rehearsal-contract.js";
import { declaredPostgres, limits } from "./migrations.js";
export const frameworks = [
  "flyway",
  "liquibase",
  "prisma",
  "typeorm",
  "alembic",
  "goose",
  "go-migrate",
] as const;
export type Framework = (typeof frameworks)[number];
export type FrameworkEntry = {
  id: string;
  path: string;
  sha256: string;
  dependsOn: string[];
};
function invalid(): never {
  throw Error("INVALID_FRAMEWORK_MANIFEST");
}
export function frameworkId(v: unknown): string {
  if (
    typeof v !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v) ||
    ["constructor", "prototype", "__proto__"].includes(v)
  )
    return invalid();
  return v;
}
export function sqlPath(v: unknown): string {
  if (typeof v !== "string" || v.length > 240 || !v.endsWith(".sql"))
    return invalid();
  const parts = v.split("/");
  if (
    parts.length > 6 ||
    parts.some(
      (p) =>
        !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(p) ||
        p.endsWith(".") ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p),
    )
  )
    return invalid();
  return v;
}
export function frameworkPath(f: Framework, path: string) {
  const parts = sqlPath(path).split("/"),
    name = parts.at(-1)!;
  // Only explicit SQL exports; framework-specific native scripts are not loaded.
  switch (f) {
    case "flyway":
      return /^V[0-9]+(?:[._][0-9]+)*__[A-Za-z0-9_-]+\.sql$/.test(name)
        ? "versioned"
        : null;
    case "prisma":
      return parts.length >= 2 &&
        /^\d{14}_[A-Za-z0-9_-]+$/.test(parts.at(-2)!) &&
        name === "migration.sql"
        ? "versioned"
        : null;
    case "go-migrate":
      return /^[0-9]{1,18}_[A-Za-z0-9_-]+\.up\.sql$/.test(name)
        ? "versioned"
        : null;
    case "goose":
      return /^[0-9]{1,18}_[A-Za-z0-9_-]+\.sql$/.test(name)
        ? "explicit-export"
        : null;
    case "liquibase":
    case "typeorm":
    case "alembic":
      return "explicit-export";
  }
}
export function parseFrameworkManifest(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "framework",
    "engine",
    "version",
    "entries",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "framework-sql-export" ||
    typeof r.framework !== "string" ||
    !frameworks.includes(r.framework as Framework) ||
    r.engine !== "postgresql" ||
    typeof r.version !== "string" ||
    !Array.isArray(r.entries) ||
    !r.entries.length ||
    r.entries.length > limits.files
  )
    return invalid();
  const framework = r.framework as Framework,
    engine = declaredPostgres(r.version);
  const entries: FrameworkEntry[] = r.entries.map((raw) => {
    const e = exactRecord(raw, ["id", "path", "sha256", "dependsOn"]),
      id = frameworkId(e.id),
      path = sqlPath(e.path);
    if (
      !frameworkPath(framework, path) ||
      !Array.isArray(e.dependsOn) ||
      e.dependsOn.length > limits.files
    )
      return invalid();
    const dependsOn = e.dependsOn.map(frameworkId);
    if (new Set(dependsOn).size !== dependsOn.length) return invalid();
    return { id, path, sha256: sha256(e.sha256), dependsOn };
  });
  if (
    new Set(entries.map((e) => e.id.toLowerCase())).size !== entries.length ||
    new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length
  )
    return invalid();
  return {
    schemaVersion: 1 as const,
    kind: "framework-sql-export" as const,
    framework,
    engine,
    entries,
  };
}
export type FrameworkManifest = ReturnType<typeof parseFrameworkManifest>;
export type LedgerCoverage =
  | "legacy-unverified"
  | "partial"
  | "declared-complete";

export function ledgerProjectionRecord(
  value: unknown,
  payload: "entries" | "rows",
) {
  const v2 =
    !!value &&
    typeof value === "object" &&
    (value as { schemaVersion?: unknown }).schemaVersion === 2;
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "framework",
    payload,
    ...(v2 ? ["coverage"] : []),
  ]);
  if (
    r.schemaVersion !== (v2 ? 2 : 1) ||
    (v2 && r.coverage !== "partial" && r.coverage !== "declared-complete")
  )
    return invalid();
  const coverage: LedgerCoverage = v2
    ? (r.coverage as "partial" | "declared-complete")
    : "legacy-unverified";
  return { r, coverage };
}

export function ledgerCoverageFields(coverage: LedgerCoverage) {
  return coverage === "legacy-unverified"
    ? { schemaVersion: 1 }
    : { schemaVersion: 2, coverage };
}

export function parseFrameworkLedger(value: unknown) {
  const { r, coverage } = ledgerProjectionRecord(value, "entries");
  if (
    r.kind !== "framework-ledger-export" ||
    typeof r.framework !== "string" ||
    !frameworks.includes(r.framework as Framework) ||
    !Array.isArray(r.entries) ||
    r.entries.length > limits.files
  )
    return invalid();
  const entries = r.entries.map((raw) => {
    const e = exactRecord(raw, ["id", "checksumKind", "checksum", "state"]);
    const id = frameworkId(e.id);
    if (e.state !== "applied" && e.state !== "failed" && e.state !== "unknown")
      return invalid();
    if (
      e.checksumKind !== "raw-sha256" &&
      e.checksumKind !== "native" &&
      e.checksumKind !== "unavailable"
    )
      return invalid();
    // Native framework checksums are intentionally not treated as exact file digests.
    if (e.checksumKind === "raw-sha256") sha256(e.checksum);
    else if (e.checksumKind === "native") {
      if (
        typeof e.checksum !== "string" ||
        !/^[A-Za-z0-9:+/_=-]{1,128}$/.test(e.checksum)
      )
        return invalid();
    } else if (e.checksum !== null) return invalid();
    return {
      id,
      checksumKind: e.checksumKind,
      checksum: e.checksum as string | null,
      state: e.state,
    };
  });
  return { framework: r.framework as Framework, coverage, entries };
}
export type FrameworkLedger = ReturnType<typeof parseFrameworkLedger>;
