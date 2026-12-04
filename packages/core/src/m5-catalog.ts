import { evidenceDigest } from "./m5-evidence.js";
import type { CatalogSnapshot } from "./relational-catalog.js";
import type { Snapshot } from "./catalog.js";

type Observation = {
  kind: "OBSERVED";
  identitySha256: string;
  metric: "schema-digest" | "data-digest";
  value: string;
};
const observed = (identity: unknown, value: unknown): Observation => ({
  kind: "OBSERVED",
  identitySha256: evidenceDigest(identity),
  metric: "schema-digest",
  value: evidenceDigest(value),
});
// Catalog names, defaults, dependency identifiers and SQL never cross this boundary.
export function relationalObjectObservations(
  snapshot: CatalogSnapshot,
  stage: string,
  point: string,
): Observation[] {
  return snapshot.objects.flatMap((o) => [
    observed(
      [stage, point, "object", o.key],
      [o.digest, [...o.dependencies].sort()],
    ),
    ...(o.components ?? []).map((c) =>
      observed(
        [stage, point, "component", o.key, c.kind, c.key],
        [c.digest, [...c.flags].sort(), c.typeShape ?? null],
      ),
    ),
  ]);
}
export function postgresObjectObservations(
  snapshot: Snapshot,
  stage: string,
  point: string,
): Observation[] {
  return snapshot.tables.flatMap((t) => [
    observed([stage, point, "table", t.namespace, t.name], {
      columns: t.columns.length,
      constraints: t.constraints.length,
      indexes: t.indexes.length,
    }),
    ...t.columns.map((c) =>
      observed([stage, point, "column", t.namespace, t.name, c.name], c),
    ),
    ...t.constraints.map((c) =>
      observed([stage, point, "constraint", t.namespace, t.name, c.name], c),
    ),
    ...t.indexes.map((c) =>
      observed([stage, point, "index", t.namespace, t.name, c.name], c),
    ),
  ]);
}
export function boundM5Observations<T extends { identitySha256: string }>(
  rows: T[],
) {
  const sorted = rows
    .slice()
    .sort((a, b) => a.identitySha256.localeCompare(b.identitySha256));
  if (new Set(sorted.map((x) => x.identitySha256)).size !== sorted.length)
    throw Error("M5_DUPLICATE_OBSERVATION");
  return {
    rows: sorted.slice(0, 256),
    omitted: Math.max(0, sorted.length - 256),
  };
}
