import { normalizeCatalog, type Snapshot } from "./catalog.js";

export const CAPTURE_VERSION = 1;
export const CAPTURE_LIMIT = 10000;
const omissionKeys = [
  "otherRelations",
  "unsupportedConstraints",
  "unsupportedIndexes",
] as const;
type OmissionKey = (typeof omissionKeys)[number];
type Omissions = Record<OmissionKey, number>;
function fail(): never {
  throw new Error("INVALID_CATALOG_CAPTURE");
}
function record(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    return fail();
  const r = value as Record<string, unknown>;
  if (
    Object.keys(r).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(r, k))
  )
    return fail();
  return r;
}
function integer(value: unknown, min: number, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    return fail();
  return value;
}
export function captureScope(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(value) ||
    /^pg_/i.test(value) ||
    value.toLowerCase() === "information_schema"
  )
    throw new Error("INVALID_CAPTURE_SCOPE");
  return value;
}
// No claims of observed or authenticated data: a capture may be edited externally.
export function importCatalogCapture(value: unknown) {
  const root = record(value, [
    "schemaVersion",
    "kind",
    "serverVersionNum",
    "transactionReadOnly",
    "scope",
    "truncated",
    "omitted",
    "tables",
  ]);
  if (
    root.schemaVersion !== CAPTURE_VERSION ||
    root.kind !== "postgresql-catalog-capture" ||
    root.transactionReadOnly !== true ||
    root.truncated !== false
  )
    return fail();
  const versionNumber = integer(root.serverVersionNum, 140000, 189999);
  // PostgreSQL >=10 encodes major * 10000 + minor; do not silently accept other layouts.
  const major = Math.floor(versionNumber / 10000),
    minor = versionNumber % 10000;
  if (minor > 999) return fail();
  const scope = captureScope(root.scope);
  const rawOmissions = record(root.omitted, omissionKeys);
  const omitted: Omissions = {
    otherRelations: 0,
    unsupportedConstraints: 0,
    unsupportedIndexes: 0,
  };
  for (const key of omissionKeys)
    omitted[key] = integer(rawOmissions[key], 0, CAPTURE_LIMIT);
  const snapshot: Snapshot = normalizeCatalog({
    version: major + "." + minor,
    scope: [scope],
    tables: root.tables,
  });
  const objects = snapshot.tables.reduce(
    (n, t) =>
      n + 1 + t.columns.length + t.constraints.length + t.indexes.length,
    0,
  );
  if (
    objects + Object.values(omitted).reduce((a, b) => a + b, 0) >
    CAPTURE_LIMIT
  )
    throw new Error("CAPTURE_LIMIT");
  return {
    snapshot,
    serverVersionNum: versionNumber,
    omitted,
    objects,
    provenance: "external-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
