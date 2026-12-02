import type { Snapshot } from "./catalog.js";
type Identity = [string, string];
export type Edge = {
  from: Identity;
  to: Identity;
  constraint: string;
  status:
    | "resolved"
    | "missing-table"
    | "missing-column"
    | "unvalidated-target";
};
const key = (id: Identity) => JSON.stringify(id);
export function catalogDependencies(snapshot: Snapshot) {
  const nodes: Identity[] = snapshot.tables.map((t) => [t.namespace, t.name]);
  const tables = new Map(
    snapshot.tables.map((t) => [key([t.namespace, t.name]), t]),
  );
  const edges: Edge[] = [];
  for (const table of snapshot.tables)
    for (const c of table.constraints) {
      if (c.kind !== "foreign" || !c.references) continue;
      const to: Identity = [c.references.namespace, c.references.table],
        target = tables.get(key(to));
      let status: Edge["status"] = "resolved";
      if (!target) status = "missing-table";
      else if (
        c.references.columns.some(
          (name) => !target.columns.some((column) => column.name === name),
        )
      )
        status = "missing-column";
      else if (
        !target.constraints.some(
          (k) =>
            (k.kind === "primary" || k.kind === "unique") &&
            k.validated &&
            JSON.stringify(k.columns) === JSON.stringify(c.references!.columns),
        )
      )
        status = "unvalidated-target";
      edges.push({
        from: [table.namespace, table.name],
        to,
        constraint: c.name,
        status,
      });
    }
  // Kahn residual includes cycles AND their blocked dependents; never call every residual node cyclic.
  const pending = new Map(nodes.map((n) => [key(n), 0]));
  const dependents = new Map<string, string[]>();
  for (const e of edges)
    if (e.status === "resolved") {
      const from = key(e.from),
        to = key(e.to);
      pending.set(from, pending.get(from)! + 1);
      const group = dependents.get(to) ?? [];
      group.push(from);
      dependents.set(to, group);
    }
  const queue = [...pending]
    .filter(([, n]) => n === 0)
    .map(([id]) => id)
    .sort();
  const visited = new Set<string>();
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]!;
    visited.add(current);
    for (const dependent of dependents.get(current) ?? []) {
      const n = pending.get(dependent)! - 1;
      pending.set(dependent, n);
      if (n === 0) queue.push(dependent);
    }
  }
  // Separate actual strongly connected components from downstream blocked dependents.
  const forward = new Map<string, string[]>(),
    reverse = new Map<string, string[]>();
  for (const n of nodes) {
    forward.set(key(n), []);
    reverse.set(key(n), []);
  }
  for (const e of edges)
    if (e.status === "resolved") {
      forward.get(key(e.from))!.push(key(e.to));
      reverse.get(key(e.to))!.push(key(e.from));
    }
  const seen = new Set<string>(),
    finish: string[] = [];
  for (const n of nodes) {
    const start = key(n);
    if (seen.has(start)) continue;
    seen.add(start);
    const stack: { id: string; next: number }[] = [{ id: start, next: 0 }];
    while (stack.length) {
      const top = stack[stack.length - 1]!,
        adjacent = forward.get(top.id)!;
      if (top.next >= adjacent.length) {
        finish.push(top.id);
        stack.pop();
        continue;
      }
      const neighbor = adjacent[top.next++]!;
      if (!seen.has(neighbor)) {
        seen.add(neighbor);
        stack.push({ id: neighbor, next: 0 });
      }
    }
  }
  const assigned = new Set<string>(),
    cyclic = new Set<string>(),
    components: string[][] = [];
  for (const start of finish.reverse()) {
    if (assigned.has(start)) continue;
    const stack = [start],
      component: string[] = [];
    assigned.add(start);
    while (stack.length) {
      const id = stack.pop()!;
      component.push(id);
      for (const neighbor of reverse.get(id)!)
        if (!assigned.has(neighbor)) {
          assigned.add(neighbor);
          stack.push(neighbor);
        }
    }
    if (component.length > 1 || forward.get(start)!.includes(start)) {
      component.sort();
      components.push(component);
      for (const id of component) cyclic.add(id);
    }
  }
  const unknown = new Set(
    edges.filter((e) => e.status !== "resolved").map((e) => key(e.from)),
  );
  const unknownQueue = [...unknown];
  for (let i = 0; i < unknownQueue.length; i++)
    for (const dependent of reverse.get(unknownQueue[i]!) ?? []) {
      if (!unknown.has(dependent)) {
        unknown.add(dependent);
        unknownQueue.push(dependent);
      }
    }
  const identities = new Map(nodes.map((n) => [key(n), n]));
  const cycles = components
    .sort((a, b) => (a[0]! < b[0]! ? -1 : a[0]! > b[0]! ? 1 : 0))
    .map((c) => c.map((id) => identities.get(id)!));
  return {
    nodes,
    edges,
    cycles,
    cycleDependents: nodes.filter(
      (n) => !visited.has(key(n)) && !cyclic.has(key(n)),
    ),
    unresolvedDependents: nodes.filter((n) => unknown.has(key(n))),
    cycleOrBlocked: nodes.filter((n) => !visited.has(key(n))),
    unresolved: edges.filter((e) => e.status !== "resolved").length,
    executable: false as const,
    completeness: "partial" as const,
  };
}
