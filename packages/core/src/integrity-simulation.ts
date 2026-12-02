import { generateSyntheticFixture } from "./synthetic-fixture.js";
import { parseIntegrityCase, type Mutation } from "./integrity-contract.js";

export type Dataset = Pick<
  ReturnType<typeof generateSyntheticFixture>,
  "customers" | "orders"
>;
export function applySyntheticMutation(data: Dataset, m: Mutation): void {
  if (m.kind === "backfill-references") {
    for (const row of data.orders)
      if (row.reference === null || row.reference === "")
        row.reference = "synthetic-backfill-" + row.id;
    return;
  }
  if (m.kind === "drop-customer") {
    const index = data.customers.findIndex((c) => c.id === m.id);
    if (index === -1) throw new Error("SIMULATION_TARGET_MISSING");
    data.customers.splice(index, 1);
    return;
  }
  const matches = data.orders.filter((o) => o.id === m.id);
  if (matches.length !== 1)
    throw new Error("SIMULATION_TARGET_AMBIGUOUS_OR_MISSING");
  const row = matches[0]!;
  switch (m.kind) {
    case "drop-order":
      data.orders.splice(data.orders.indexOf(row), 1);
      break;
    case "duplicate-order":
      data.orders.push({ ...row });
      break;
    case "orphan-order":
      row.customerId = 10001;
      break;
    case "alter-amount":
      row.amountCents = -1;
      break;
    case "clear-reference":
      row.reference = null;
      break;
    case "mark-paid":
      row.status = "paid";
      break;
    case "mark-pending":
      row.status = "pending";
      break;
    case "mark-cancelled":
      row.status = "cancelled";
      break;
  }
}
export function cloneDataset(data: Dataset): Dataset {
  return {
    customers: data.customers.map((c) => ({ ...c })),
    orders: data.orders.map((o) => ({ ...o })),
  };
}
export function simulateIntegrityCase(input: unknown) {
  const scenario = parseIntegrityCase(input),
    generated = generateSyntheticFixture(scenario.fixture);
  const before: Dataset = {
    customers: generated.customers,
    orders: generated.orders,
  };
  const after = cloneDataset(before);
  let applied = 0;
  try {
    for (const mutation of scenario.mutations) {
      applySyntheticMutation(after, mutation);
      applied++;
    }
  } catch {
    return { scenario, before, after, applied, complete: false as const };
  }
  return { scenario, before, after, applied, complete: true as const };
}
