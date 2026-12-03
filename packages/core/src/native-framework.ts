import { exactRecord, boundedInteger } from "./rehearsal-contract.js";
import { declaredPostgres, limits } from "./migrations.js";
import {
  frameworkId,
  frameworkPath,
  parseFrameworkLedger,
  ledgerProjectionRecord,
  ledgerCoverageFields,
  sqlPath,
  type FrameworkManifest,
} from "./framework-manifest.js";

export const nativeFrameworks = ["flyway", "prisma", "go-migrate"] as const;
export type NativeFramework = (typeof nativeFrameworks)[number];
function fail(): never {
  throw Error("UNSUPPORTED_NATIVE_FORMAT");
}
export function nativeFramework(value: unknown): NativeFramework {
  if (
    typeof value !== "string" ||
    !nativeFrameworks.includes(value as NativeFramework)
  )
    return fail();
  return value as NativeFramework;
}
export function nativeVersion(framework: NativeFramework, path: string) {
  if (!frameworkPath(framework, path)) return fail();
  const parts = sqlPath(path).split("/"),
    name = parts.at(-1)!;
  const token =
    framework === "flyway"
      ? name.slice(1).split("__")[0]!
      : framework === "prisma"
        ? parts.at(-2)!.slice(0, 14)
        : name.split("_")[0]!;
  const segments = token.split(/[._]/);
  if (segments.length > 12 || segments.some((s) => s.length > 18))
    return fail();
  const normalized = segments.map((s) => BigInt(s).toString());
  if (framework === "flyway")
    while (normalized.length > 1 && normalized.at(-1) === "0") normalized.pop();
  return normalized.join(".");
}
export function compareNativeVersions(a: string, b: string) {
  const x = a.split("."),
    y = b.split(".");
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const l = BigInt(x[i] ?? "0"),
      r = BigInt(y[i] ?? "0");
    if (l !== r) return l < r ? -1 : 1;
  }
  return 0;
}
export function parseNativeSelection(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "framework",
    "version",
    "paths",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "native-framework-selection" ||
    typeof r.version !== "string" ||
    !Array.isArray(r.paths) ||
    r.paths.length < 1 ||
    r.paths.length > limits.files
  )
    return fail();
  const framework = nativeFramework(r.framework),
    version = declaredPostgres(r.version).version;
  const entries = r.paths
    .map((p) => {
      const path = sqlPath(p),
        id = frameworkId(nativeVersion(framework, path));
      return { path, id };
    })
    .sort((a, b) => compareNativeVersions(a.id, b.id));
  if (
    new Set(entries.map((e) => e.id)).size !== entries.length ||
    new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length
  )
    throw Error("AMBIGUOUS_NATIVE_VERSION");
  return { framework, version, entries };
}
export function compareMigrationVersions(
  before: FrameworkManifest,
  after: FrameworkManifest,
) {
  if (
    before.framework !== after.framework ||
    before.engine.version !== after.engine.version
  )
    throw Error("INCOMPARABLE_MANIFESTS");
  const old = new Map(before.entries.map((e, i) => [e.id, { e, i }]));
  const next = new Map(after.entries.map((e, i) => [e.id, { e, i }]));
  const changes = after.entries.map((e, i) => {
    const previous = old.get(e.id);
    if (!previous)
      return {
        before: null,
        after: i + 1,
        change: "ADDED" as const,
        reordered: false,
        dependenciesChanged: false,
        pathChanged: false,
      };
    return {
      before: previous.i + 1,
      after: i + 1,
      change:
        previous.e.sha256 === e.sha256
          ? ("UNCHANGED" as const)
          : ("BYTES_CHANGED" as const),
      reordered: previous.i !== i,
      dependenciesChanged:
        JSON.stringify([...previous.e.dependsOn].sort()) !==
        JSON.stringify([...e.dependsOn].sort()),
      pathChanged: previous.e.path !== e.path,
    };
  });
  const removed = before.entries.flatMap((e, i) =>
    next.has(e.id)
      ? []
      : [{ before: i + 1, after: null, change: "REMOVED" as const }],
  );
  return {
    kind: "framework-version-comparison",
    framework: before.framework,
    changes: [...changes, ...removed],
    verdict: "INCONCLUSIVE",
    executable: false,
    provenance: "declared-unverified",
  } as const;
}
// Explicit metadata projections, not arbitrary database rows or a live connector.
export function observedRankGaps(rows: readonly { rank: number }[]) {
  return rows.flatMap((row, i) => {
    const previous = rows[i - 1];
    return previous && row.rank > previous.rank + 1
      ? [{ after: previous.rank, before: row.rank }]
      : [];
  });
}

export function normalizeNativeLedger(
  input: unknown,
  manifest?: Pick<FrameworkManifest, "framework" | "entries">,
) {
  const { r, coverage } = ledgerProjectionRecord(input, "rows");
  if (
    r.kind !== "native-ledger-projection" ||
    !Array.isArray(r.rows) ||
    r.rows.length > limits.files
  )
    return fail();
  const framework = nativeFramework(r.framework);
  if (framework === "flyway") {
    const rows = r.rows
      .map((raw) => {
        const e = exactRecord(raw, [
          "installed_rank",
          "version",
          "checksum",
          "success",
        ]);
        const rank = boundedInteger(e.installed_rank, 1, 2147483647);
        if (
          typeof e.version !== "string" ||
          !/^\d+(?:[._]\d+)*$/.test(e.version) ||
          e.version.length > 60 ||
          typeof e.success !== "boolean"
        )
          return fail();
        const id = nativeVersion(
          "flyway",
          "V" + e.version + "__projection.sql",
        );
        const checksum =
          e.checksum === null
            ? null
            : String(boundedInteger(e.checksum, -2147483648, 2147483647));
        return {
          rank,
          id,
          checksum,
          checksumKind: checksum === null ? "unavailable" : "native",
          state: e.success ? "applied" : "failed",
        };
      })
      .sort((a, b) => a.rank - b.rank);
    if (new Set(rows.map((e) => e.rank)).size !== rows.length)
      throw Error("AMBIGUOUS_LEDGER_ORDER");
    return {
      ...parseFrameworkLedger({
        ...ledgerCoverageFields(coverage),
        kind: "framework-ledger-export",
        framework,
        entries: rows.map(({ rank, ...e }) => e),
      }),
      rankGaps: observedRankGaps(rows),
    };
  }
  if (framework === "prisma") {
    const entries = r.rows.map((raw) => {
      const e = exactRecord(raw, [
        "migration_name",
        "checksum",
        "finished",
        "rolled_back",
      ]);
      if (
        typeof e.migration_name !== "string" ||
        typeof e.checksum !== "string" ||
        !/^[a-f0-9]{64}$/.test(e.checksum) ||
        typeof e.finished !== "boolean" ||
        typeof e.rolled_back !== "boolean" ||
        (e.finished && e.rolled_back)
      )
        return fail();
      const id = nativeVersion("prisma", e.migration_name + "/migration.sql");
      const local = manifest?.entries.find((entry) => entry.id === id);
      if (local && local.path.split("/").at(-2) !== e.migration_name)
        throw Error("FRAMEWORK_NATIVE_IDENTITY");
      return {
        id,
        checksum: e.checksum,
        checksumKind: "native",
        state: e.rolled_back ? "unknown" : e.finished ? "applied" : "unknown",
      };
    });
    // Input must already be explicitly ordered by the exporter; do not invent application order.
    return parseFrameworkLedger({
      ...ledgerCoverageFields(coverage),
      kind: "framework-ledger-export",
      framework,
      entries,
    });
  }
  // golang-migrate stores a current version, not a complete applied-history ledger.
  return fail();
}
