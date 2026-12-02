import type { Dataset } from "./integrity-simulation.js";
type Row = { id: number };
function index<T extends Row>(rows: readonly T[]) {
  const result = new Map<number, T>();
  for (const row of rows) {
    if (result.has(row.id)) return undefined;
    result.set(row.id, row);
  }
  return result;
}
function compareRows<T extends Row>(
  before: readonly T[],
  after: readonly T[],
  equal: (a: T, b: T) => boolean,
) {
  const a = index(before),
    b = index(after);
  if (!a || !b) return { missing: 0, added: 0, changed: 0, comparable: false };
  let missing = 0,
    added = 0,
    changed = 0;
  for (const [id, row] of a) {
    const other = b.get(id);
    if (!other) missing++;
    else if (!equal(row, other)) changed++;
  }
  for (const id of b.keys()) if (!a.has(id)) added++;
  return { missing, added, changed, comparable: true };
}
export function compareRecoveryStates(
  before: Dataset,
  after: Dataset,
  legacyOnly = false,
) {
  const customers = compareRows(
    before.customers,
    after.customers,
    (a, b) => a.active === b.active,
  );
  const orders = compareRows(
    before.orders,
    after.orders,
    (a, b) =>
      a.customerId === b.customerId &&
      a.amountCents === b.amountCents &&
      a.status === b.status &&
      (legacyOnly || a.reference === b.reference),
  );
  const comparable = customers.comparable && orders.comparable;
  const missing = customers.missing + orders.missing,
    added = customers.added + orders.added,
    changed = customers.changed + orders.changed;
  return {
    comparable,
    missing: comparable ? missing : null,
    added: comparable ? added : null,
    changed: comparable ? changed : null,
    result: !comparable
      ? ("INCONCLUSIVE" as const)
      : missing + added + changed === 0
        ? ("PASS" as const)
        : ("FAIL" as const),
  };
}
export function recoveryMetrics(data: Dataset) {
  const customers = new Set(data.customers.map((c) => c.id));
  return {
    customers: data.customers.length,
    orders: data.orders.length,
    duplicateOrders:
      data.orders.length - new Set(data.orders.map((o) => o.id)).size,
    duplicateCustomers: data.customers.length - customers.size,
    orphans: data.orders.filter((o) => !customers.has(o.customerId)).length,
    remainingReferences: data.orders.filter(
      (o) => o.reference === null || o.reference === "",
    ).length,
    invalidAmounts: data.orders.filter(
      (o) => o.amountCents < 0 || o.amountCents > 1000000,
    ).length,
    amountCents: data.orders.reduce((total, o) => total + o.amountCents, 0),
  };
}
