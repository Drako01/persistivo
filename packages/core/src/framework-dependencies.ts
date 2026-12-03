import type { FrameworkEntry } from "./framework-manifest.js";
export function inspectFrameworkDependencies(
  entries: readonly FrameworkEntry[],
) {
  const positions = new Map(entries.map((e, i) => [e.id, i])),
    edges: {
      from: number;
      to: number | null;
      status: "resolved" | "missing" | "out-of-order";
    }[] = [];
  const graph = entries.map((e) =>
    e.dependsOn.flatMap((id) =>
      positions.has(id) ? [positions.get(id)!] : [],
    ),
  );
  const cycle = new Set<number>(),
    missing = new Set<number>(),
    outOfOrder = new Set<number>();
  for (const [i, e] of entries.entries()) {
    for (const id of e.dependsOn) {
      const j = positions.get(id);
      if (j === undefined) {
        missing.add(i);
        edges.push({ from: i + 1, to: null, status: "missing" });
      } else {
        if (j >= i) outOfOrder.add(i);
        edges.push({
          from: i + 1,
          to: j + 1,
          status: j >= i ? "out-of-order" : "resolved",
        });
      }
    }
    const reachable = new Set<number>(),
      stack = [...graph[i]!];
    while (stack.length) {
      const n = stack.pop()!;
      if (reachable.has(n)) continue;
      reachable.add(n);
      stack.push(...graph[n]!);
    }
    if (reachable.has(i)) cycle.add(i);
  }
  const affected = new Set([...cycle, ...missing, ...outOfOrder]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [i, deps] of graph.entries())
      if (!affected.has(i) && deps.some((n) => affected.has(n))) {
        affected.add(i);
        changed = true;
      }
  }
  const pending = graph.map((deps) => deps.length),
    dependents = entries.map(() => [] as number[]);
  for (const [i, deps] of graph.entries())
    for (const dependency of deps) dependents[dependency]!.push(i);
  const order = pending.flatMap((count, i) => (count === 0 ? [i] : []));
  for (let i = 0; i < order.length; i++)
    for (const dependent of dependents[order[i]!]!) {
      pending[dependent] = pending[dependent]! - 1;
      if (pending[dependent] === 0) order.push(dependent);
    }
  return {
    nodes: entries.map((_, i) => i + 1),
    order: cycle.size || missing.size ? null : order.map((i) => i + 1),
    edges,
    cycles: [...cycle].sort((a, b) => a - b).map((i) => i + 1),
    missing: [...missing].map((i) => i + 1),
    outOfOrder: [...outOfOrder].map((i) => i + 1),
    blocked: [...affected].sort((a, b) => a - b).map((i) => i + 1),
    executable: false as const,
  };
}
