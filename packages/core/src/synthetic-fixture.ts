import { syntheticFixture } from "./rehearsal-contract.js";

// Deterministic integer generator, no business input, clock, network or SQL.
export function generateSyntheticFixture(input: unknown) {
  const spec = syntheticFixture(input);
  let state = spec.seed >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
  const customers = Array.from(
    { length: Math.max(2, Math.ceil(spec.rows / 4)) },
    (_, i) => ({ id: i + 1, active: i % 4 !== 0 }),
  );
  const orders = Array.from({ length: spec.rows }, (_, i) => ({
    id: i + 1,
    customerId: customers[next() % customers.length]!.id,
    amountCents: i % 8 === 0 ? 0 : i % 8 === 1 ? 1000000 : next() % 100001,
    reference:
      i % 5 === 0 ? null : i % 5 === 1 ? "" : "synthetic-" + (next() % 97),
    status:
      i % 3 === 0
        ? ("pending" as const)
        : i % 3 === 1
          ? ("paid" as const)
          : ("cancelled" as const),
  }));
  const expected = {
    customers: customers.length,
    orders: orders.length,
    uniqueOrderIds: orders.length,
    nullReferences: orders.filter((o) => o.reference === null).length,
    emptyReferences: orders.filter((o) => o.reference === "").length,
    zeroAmounts: orders.filter((o) => o.amountCents === 0).length,
    totalAmountCents: orders.reduce((n, o) => n + o.amountCents, 0),
    orphanOrders: 0,
    minimumAmountCents: 0,
    maximumAmountCents: 1000000,
  };
  return { spec, customers, orders, expected };
}
