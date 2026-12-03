import { resolveEngine, type EngineFamily } from "./engine-registry.js";
import { dependencyCycles } from "./dependency-cycles.js";
import { driftReviewPriority } from "./drift-priority.js";
import {
  compareTypeShapes,
  parseTypeShape,
  type TypeShape,
  type TypeTransition,
} from "./type-transition.js";
export type CatalogFamily = Exclude<EngineFamily, "postgresql">;
export type CatalogRow = readonly string[];
export type CatalogComponentKind =
  | "table"
  | "column"
  | "constraint"
  | "index"
  | "foreign-key"
  | "rule"
  | "definition";
export type CatalogComponent = {
  kind: CatalogComponentKind;
  key: string;
  digest: string;
  flags: readonly string[];
  typeShape?: TypeShape;
};
export type CatalogObject = {
  key: string;
  digest: string;
  dependencies: readonly string[];
  components?: readonly CatalogComponent[];
};
const componentKinds = [
  "table",
  "column",
  "constraint",
  "index",
  "foreign-key",
  "rule",
  "definition",
];
export type CatalogSnapshot = {
  schemaVersion: 1;
  family: CatalogFamily;
  version: string;
  scopeSha256: string;
  sourceSha256: string;
  objects: readonly CatalogObject[];
  omissions: readonly string[];
};
const sha = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("CATALOG_SHAPE");
  return v as Record<string, unknown>;
};
const keys = (r: Record<string, unknown>, allowed: string[]) => {
  if (
    Object.keys(r).length !== allowed.length ||
    allowed.some((k) => !Object.hasOwn(r, k))
  )
    throw Error("CATALOG_SHAPE");
};
export function parseRelationalCatalog(input: unknown): CatalogSnapshot {
  const r = record(input);
  keys(r, [
    "schemaVersion",
    "family",
    "version",
    "scopeSha256",
    "sourceSha256",
    "objects",
    "omissions",
  ]);
  if (
    r.schemaVersion !== 1 ||
    !["mysql", "mariadb", "sqlite"].includes(String(r.family)) ||
    typeof r.version !== "string" ||
    !sha(r.scopeSha256) ||
    !sha(r.sourceSha256) ||
    !Array.isArray(r.objects) ||
    r.objects.length > 1000 ||
    !Array.isArray(r.omissions) ||
    r.omissions.length > 32 ||
    r.omissions.some((v) => typeof v !== "string" || !/^[A-Z_]{1,80}$/.test(v))
  )
    throw Error("CATALOG_SHAPE");
  const family = r.family as CatalogFamily;
  resolveEngine(family).describe(r.version);
  let total = 0;
  const objects = r.objects.map((v) => {
    const o = record(v);
    keys(o, [
      "key",
      "digest",
      "dependencies",
      ...(Object.hasOwn(o, "components") ? ["components"] : []),
    ]);
    if (
      !sha(o.key) ||
      !sha(o.digest) ||
      !Array.isArray(o.dependencies) ||
      o.dependencies.length > 256 ||
      o.dependencies.some((d) => !sha(d)) ||
      new Set(o.dependencies).size !== o.dependencies.length
    )
      throw Error("CATALOG_OBJECT");
    const result: CatalogObject = {
      key: o.key,
      digest: o.digest,
      dependencies: [...o.dependencies].sort() as string[],
    };
    if (Object.hasOwn(o, "components")) {
      if (!Array.isArray(o.components) || o.components.length > 2048)
        throw Error("CATALOG_COMPONENT_LIMIT");
      total += o.components.length;
      if (total > 20000) throw Error("CATALOG_COMPONENT_LIMIT");
      const components = o.components.map((value) => {
        const c = record(value);
        keys(c, [
          "kind",
          "key",
          "digest",
          "flags",
          ...(Object.hasOwn(c, "typeShape") ? ["typeShape"] : []),
        ]);
        if (
          typeof c.kind !== "string" ||
          !componentKinds.includes(c.kind) ||
          !sha(c.key) ||
          !sha(c.digest) ||
          !Array.isArray(c.flags) ||
          c.flags.length > 16 ||
          c.flags.some(
            (f) => typeof f !== "string" || !/^[A-Z_]{1,32}$/.test(f),
          ) ||
          new Set(c.flags).size !== c.flags.length ||
          (Object.hasOwn(c, "typeShape") &&
            (c.kind !== "column" || family === "sqlite"))
        )
          throw Error("CATALOG_COMPONENT");
        return {
          kind: c.kind as CatalogComponentKind,
          key: c.key,
          digest: c.digest,
          flags: [...c.flags].sort() as string[],
          ...(Object.hasOwn(c, "typeShape")
            ? {
                typeShape: parseTypeShape(
                  c.typeShape,
                  family === "sqlite" ? undefined : family,
                ),
              }
            : {}),
        };
      });
      if (new Set(components.map((c) => c.key)).size !== components.length)
        throw Error("CATALOG_COMPONENT_DUPLICATE");
      result.components = components.sort((a, b) => a.key.localeCompare(b.key));
    }
    return result;
  });
  if (new Set(objects.map((o) => o.key)).size !== objects.length)
    throw Error("CATALOG_DUPLICATE");
  return {
    schemaVersion: 1,
    family,
    version: r.version,
    scopeSha256: r.scopeSha256,
    sourceSha256: r.sourceSha256,
    objects: objects.sort((a, b) => a.key.localeCompare(b.key)),
    omissions: [...new Set(r.omissions as string[])].sort(),
  };
}
export function catalogDependencies(input: unknown) {
  const s = parseRelationalCatalog(input),
    objects = new Map(s.objects.map((o) => [o.key, o])),
    unresolved = new Set<string>(),
    forward = new Map<string, string[]>(),
    reverse = new Map<string, string[]>(),
    pending = new Map<string, number>();
  for (const key of objects.keys()) {
    forward.set(key, []);
    reverse.set(key, []);
    pending.set(key, 0);
  }
  for (const object of s.objects) {
    for (const dependency of [...object.dependencies].sort()) {
      if (!objects.has(dependency)) {
        unresolved.add(dependency);
        continue;
      }
      forward.get(object.key)!.push(dependency);
      reverse.get(dependency)!.push(object.key);
      pending.set(object.key, pending.get(object.key)! + 1);
    }
  }
  const { cyclic } = dependencyCycles([...objects.keys()], forward, reverse);
  const order = [...pending]
    .filter(([, count]) => count === 0)
    .map(([key]) => key)
    .sort();
  for (let i = 0; i < order.length; i++) {
    for (const dependent of reverse.get(order[i]!)!) {
      const count = pending.get(dependent)! - 1;
      pending.set(dependent, count);
      if (count === 0) order.push(dependent);
    }
  }
  return {
    objects: objects.size,
    cycles: [...cyclic].sort(),
    unresolved: [...unresolved].sort(),
    order: cyclic.size || unresolved.size ? null : order,
    release: "INCONCLUSIVE" as const,
  };
}
export function compareRelationalCatalogs(a: unknown, b: unknown) {
  const before = parseRelationalCatalog(a),
    after = parseRelationalCatalog(b);
  const comparable =
    before.family === after.family &&
    before.version === after.version &&
    before.scopeSha256 === after.scopeSha256 &&
    before.sourceSha256 === after.sourceSha256 &&
    JSON.stringify(before.omissions) === JSON.stringify(after.omissions);
  const changes: {
      key: string;
      kind: "added" | "removed" | "changed";
      certainty: "declared-only" | "unknown";
    }[] = [],
    componentChanges: {
      object: string;
      key: string;
      component: CatalogComponentKind;
      kind: "added" | "removed" | "changed";
      certainty: "declared-only" | "unknown";
      typeTransition?: TypeTransition;
      fields?: string[];
    }[] = [];
  if (comparable) {
    const left = new Map(before.objects.map((o) => [o.key, o])),
      right = new Map(after.objects.map((o) => [o.key, o]));
    for (const [key, value] of left) {
      const next = right.get(key);
      if (!next) changes.push({ key, kind: "removed", certainty: "unknown" });
      else if (
        value.digest !== next.digest ||
        JSON.stringify([...value.dependencies].sort()) !==
          JSON.stringify([...next.dependencies].sort()) ||
        JSON.stringify(value.components) !== JSON.stringify(next.components)
      )
        changes.push({
          key,
          kind: "changed",
          certainty:
            Boolean(value.components) !== Boolean(next.components)
              ? "unknown"
              : "declared-only",
        });
    }
    for (const key of right.keys())
      if (!left.has(key))
        changes.push({ key, kind: "added", certainty: "unknown" });
    for (const key of new Set([...left.keys(), ...right.keys()])) {
      const l = left.get(key),
        r = right.get(key);
      if ((l && !l.components) || (r && !r.components)) continue; // historical table-level snapshots cannot infer column drift
      const a = new Map((l?.components ?? []).map((c) => [c.key, c])),
        b = new Map((r?.components ?? []).map((c) => [c.key, c]));
      for (const [id, c] of a) {
        const next = b.get(id);
        if (!next)
          componentChanges.push({
            object: key,
            key: id,
            component: c.kind,
            kind: "removed",
            certainty: "unknown",
          });
        else if (
          c.digest !== next.digest ||
          c.kind !== next.kind ||
          JSON.stringify(c.flags) !== JSON.stringify(next.flags) ||
          JSON.stringify(c.typeShape) !== JSON.stringify(next.typeShape)
        )
          componentChanges.push({
            object: key,
            key: id,
            component: c.kind,
            kind: "changed",
            certainty:
              c.kind !== next.kind ||
              Boolean(c.typeShape) !== Boolean(next.typeShape)
                ? "unknown"
                : "declared-only",
            fields: [
              ...(c.digest !== next.digest ? ["digest"] : []),
              ...(c.kind !== next.kind ? ["kind"] : []),
              ...(JSON.stringify(c.flags) !== JSON.stringify(next.flags)
                ? ["flags"]
                : []),
              ...(JSON.stringify(c.typeShape) !== JSON.stringify(next.typeShape)
                ? ["typeShape"]
                : []),
            ],
            ...(c.kind === "column" &&
            next.kind === "column" &&
            JSON.stringify(c.typeShape) !== JSON.stringify(next.typeShape)
              ? {
                  typeTransition: compareTypeShapes(
                    c.typeShape ?? null,
                    next.typeShape ?? null,
                  ),
                }
              : {}),
          });
      }
      for (const [id, c] of b)
        if (!a.has(id))
          componentChanges.push({
            object: key,
            key: id,
            component: c.kind,
            kind: "added",
            certainty: "unknown",
          });
    }
  }
  return {
    comparable,
    changes: changes
      .sort((x, y) => x.key.localeCompare(y.key))
      .map((change) => ({ ...change, priority: driftReviewPriority(change) })),
    componentChanges: componentChanges
      .sort(
        (x, y) =>
          x.object.localeCompare(y.object) || x.key.localeCompare(y.key),
      )
      .map((change) => ({ ...change, priority: driftReviewPriority(change) })),
    before: catalogDependencies(before),
    after: catalogDependencies(after),
    release: "INCONCLUSIVE" as const,
  };
}
