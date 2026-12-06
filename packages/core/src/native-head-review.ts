import type { FrameworkEntry } from "./framework-manifest.js";
import { inspectFrameworkDependencies } from "./framework-dependencies.js";

/** Declared reachability is not proof of applied migrations. */
export function reviewDeclaredHeads(
  entries: readonly FrameworkEntry[],
  heads: readonly string[],
) {
  const graph = inspectFrameworkDependencies(entries);
  const positions = new Map(entries.map((entry, i) => [entry.id, i + 1]));
  const prerequisites = new Map<number, number[]>();
  const referenced = new Set<number>();
  for (const edge of graph.edges) {
    if (edge.to === null) continue;
    const values = prerequisites.get(edge.from) ?? [];
    values.push(edge.to);
    prerequisites.set(edge.from, values);
    referenced.add(edge.to);
  }
  const expectedHeads = graph.order
    ? graph.nodes.filter((ordinal) => !referenced.has(ordinal))
    : [];
  const matchedHeads = heads
    .flatMap((id) => {
      const ordinal = positions.get(id);
      return ordinal === undefined ? [] : [ordinal];
    })
    .sort((a, b) => a - b);
  const unknownHeads = heads.length - matchedHeads.length;
  const ancestors = new Set<number>();
  const redundantHeads: number[] = [];
  if (graph.order) {
    for (const ordinal of matchedHeads) {
      const visited = new Set<number>();
      const queue = [...(prerequisites.get(ordinal) ?? [])];
      for (let i = 0; i < queue.length; i++) {
        const parent = queue[i]!;
        if (visited.has(parent)) continue;
        visited.add(parent);
        queue.push(...(prerequisites.get(parent) ?? []));
      }
      for (const parent of visited) ancestors.add(parent);
    }
    redundantHeads.push(...matchedHeads.filter((id) => ancestors.has(id)));
  }
  const observed = new Set(matchedHeads);
  const graphComplete = graph.order !== null;
  return {
    expectedHeads,
    matchedHeads,
    unknownHeads,
    redundantHeads,
    declaredAncestors: [...ancestors].sort((a, b) => a - b),
    unobservedExpectedHeads: expectedHeads.filter((id) => !observed.has(id)),
    graphComplete,
    headAlignment:
      !graphComplete || unknownHeads
        ? "unknown"
        : redundantHeads.length
          ? "inconsistent"
          : expectedHeads.length === matchedHeads.length &&
              expectedHeads.every((id) => observed.has(id))
            ? "aligned"
            : "different",
  } as const;
}
