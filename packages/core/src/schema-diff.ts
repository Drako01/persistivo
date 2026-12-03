import type { Snapshot, Table } from "./catalog.js";
import {
  compareTypeShapes,
  describeTypeShape,
  type TypeTransition,
} from "./type-transition.js";
export type Difference = {
  object: "table" | "column" | "constraint" | "index";
  identity: string[];
  kind: "metadata-changed" | "only-before" | "only-after";
  fields: string[];
  certainty: "declared-only" | "unknown";
  typeTransition?: TypeTransition;
};
const key = (namespace: string, name: string) =>
  JSON.stringify([namespace, name]);
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
function compareMembers<T extends { name: string }>(
  before: T[],
  after: T[],
  object: Difference["object"],
  table: Table,
  fields: (a: T, b: T) => string[],
  typeTransition?: (a: T, b: T) => TypeTransition,
): Difference[] {
  const old = new Map(before.map((x) => [x.name, x])),
    next = new Map(after.map((x) => [x.name, x]));
  const result: Difference[] = [];
  for (const name of [...new Set([...old.keys(), ...next.keys()])].sort()) {
    const a = old.get(name),
      b = next.get(name),
      identity = [table.namespace, table.name, name];
    if (!a || !b)
      result.push({
        object,
        identity,
        kind: a ? "only-before" : "only-after",
        fields: [],
        certainty: "unknown",
      });
    else {
      const changed = fields(a, b);
      if (changed.length)
        result.push({
          object,
          identity,
          kind: "metadata-changed",
          fields: changed,
          ...(typeTransition && changed.includes("type")
            ? { typeTransition: typeTransition(a, b) }
            : {}),
          certainty:
            changed.some((k) => !Object.hasOwn(a, k) || !Object.hasOwn(b, k)) ||
            (changed.includes("references") &&
              !same(
                Object.keys(
                  (a as { references?: object }).references ?? {},
                ).sort(),
                Object.keys(
                  (b as { references?: object }).references ?? {},
                ).sort(),
              ))
              ? "unknown"
              : "declared-only",
        });
    }
  }
  return result;
}
export function compareSchemas(before: Snapshot, after: Snapshot) {
  const comparable =
    before.schemaVersion === after.schemaVersion &&
    same(before.engine, after.engine) &&
    same(before.scope, after.scope) &&
    before.provenance === after.provenance &&
    before.sourceSha256 === after.sourceSha256 &&
    before.completeness === after.completeness &&
    same([...before.omissions].sort(), [...after.omissions].sort());
  const differences: Difference[] = [];
  if (comparable) {
    const old = new Map(
        before.tables.map((t) => [key(t.namespace, t.name), t]),
      ),
      next = new Map(after.tables.map((t) => [key(t.namespace, t.name), t]));
    for (const id of [...new Set([...old.keys(), ...next.keys()])].sort()) {
      const a = old.get(id),
        b = next.get(id);
      if (!a || !b) {
        const t = a ?? b!;
        differences.push({
          object: "table",
          identity: [t.namespace, t.name],
          kind: a ? "only-before" : "only-after",
          fields: [],
          certainty: "unknown",
        });
        continue;
      }
      differences.push(
        ...compareMembers(
          a.columns,
          b.columns,
          "column",
          a,
          (x, y) =>
            [
              "ordinal",
              "type",
              "nullable",
              "defaultPresent",
              "defaultSha256",
              "collation",
              "identity",
              "generated",
            ].filter(
              (k) => !same(x[k as keyof typeof x], y[k as keyof typeof y]),
            ),
          (x, y) =>
            compareTypeShapes(
              describeTypeShape("postgresql", x.type),
              describeTypeShape("postgresql", y.type),
            ),
        ),
      );
      differences.push(
        ...compareMembers(
          a.constraints,
          b.constraints,
          "constraint",
          a,
          (x, y) =>
            [
              "kind",
              "columns",
              "validated",
              "references",
              "deferrable",
              "initiallyDeferred",
            ].filter(
              (k) => !same(x[k as keyof typeof x], y[k as keyof typeof y]),
            ),
        ),
      );
      differences.push(
        ...compareMembers(a.indexes, b.indexes, "index", a, (x, y) =>
          [
            "columns",
            "unique",
            "valid",
            "method",
            "order",
            "ready",
            "live",
            "nullsNotDistinct",
            "nullOrder",
          ].filter(
            (k) => !same(x[k as keyof typeof x], y[k as keyof typeof y]),
          ),
        ),
      );
    }
  }
  return {
    comparable,
    differences,
    verdict: "INCONCLUSIVE" as const,
    limitations: [
      ...new Set([
        ...before.omissions,
        ...after.omissions,
        "DECLARED_METADATA_ONLY",
        ...(!before.sourceSha256 || !after.sourceSha256
          ? ["SOURCE_IDENTITY_UNVERIFIED"]
          : []),
        ...(before.sourceSha256 !== after.sourceSha256
          ? ["INCOMPATIBLE_SOURCE_IDENTITY"]
          : []),
        ...(!comparable ? ["INCOMPATIBLE_SCOPE_OR_ENGINE"] : []),
      ]),
    ].sort(),
  };
}
