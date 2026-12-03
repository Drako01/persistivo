import { dependencyCycles } from "./dependency-cycles.js";
import type { inspectFrameworkDependencies } from "./framework-dependencies.js";
import type { reviewRelationalDependencies } from "./relational-risk.js";

export function combineFrameworkDependencies(
  declared: ReturnType<typeof inspectFrameworkDependencies>,
  sql: ReturnType<typeof reviewRelationalDependencies>,
) {
  const nodes = declared.nodes;
  const edges = [
    ...declared.edges.map((e) => ({ ...e, origin: "declared" as const })),
    ...sql.edges.map((e) => ({ ...e, origin: "sql" as const })),
  ];
  if (edges.length > 30000) throw Error("DEPENDENCY_LIMIT");
  const keys = nodes.map(String);
  const forward = new Map(keys.map((key) => [key, [] as string[]]));
  const reverse = new Map(keys.map((key) => [key, [] as string[]]));
  for (const e of edges) {
    if (e.to === null || (e.from === e.to && e.origin === "sql")) continue;
    forward.get(String(e.to))!.push(String(e.from));
    reverse.get(String(e.from))!.push(String(e.to));
  }
  const cycles = dependencyCycles(keys, forward, reverse).components
    .map((group) => group.map(Number).sort((a, b) => a - b))
    .sort((a, b) => a[0]! - b[0]!);
  const unresolved = edges.filter(
    (edge) =>
      ("status" in edge ? edge.status : edge.kind) !== "resolved",
  ).length;
  const pending = new Map(keys.map((key) => [key, reverse.get(key)!.length]));
  const order = keys.filter((key) => pending.get(key) === 0);
  for (let i = 0; i < order.length; i++)
    for (const dependent of forward.get(order[i]!)!) {
      const count = pending.get(dependent)! - 1;
      pending.set(dependent, count);
      if (count === 0) order.push(dependent);
    }
  return {
    nodes,
    edges,
    cycles,
    unresolved,
    unknownOrdinals: sql.unknownOrdinals,
    duplicateOrdinals: sql.duplicateOrdinals,
    order:
      unresolved ||
      cycles.length ||
      sql.unknownOrdinals.length ||
      sql.duplicateOrdinals.length ||
      order.length !== nodes.length
        ? null
        : order.map(Number),
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
