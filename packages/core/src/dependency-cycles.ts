/** Exact cycle membership; downstream dependents are not cycle members. */
export function dependencyCycles(
  nodes: readonly string[],
  forward: ReadonlyMap<string, readonly string[]>,
  reverse: ReadonlyMap<string, readonly string[]>,
) {
  const seen = new Set<string>(),
    finish: string[] = [];
  for (const start of nodes) {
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
  return { cyclic, components };
}
