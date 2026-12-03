import { boundedInteger, exactRecord } from "./rehearsal-contract.js";
import { generateSyntheticFixture } from "./synthetic-fixture.js";

const field = (
  name: string,
  type: "integer" | "text" = "integer",
  nullable = false,
  primary = false,
) => ({ name, type, nullable, primary });

const foreignKey = (name: string, column: string, targetTable: string) => ({
  name,
  column,
  targetTable,
  targetColumn: "id",
  onDelete: "RESTRICT",
});

const insert = (
  table: string,
  columns: string[],
  values: (number | string | null)[],
) => ({ kind: "insert", table, columns, values });

/** Pure synthetic program. Only the owned rehearsal runner materializes it. */
export function relationalCommerceFixture(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "seed",
    "rows",
    "clock",
    "profile",
  ]);
  if (
    r.schemaVersion !== 1 ||
    (r.profile !== "commerce" && r.profile !== "duplicate-reference") ||
    typeof r.clock !== "string" ||
    !/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/.test(r.clock)
  )
    throw Error("RELATIONAL_FIXTURE_INVALID");
  const time = new Date(r.clock);
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== r.clock)
    throw Error("RELATIONAL_FIXTURE_CLOCK");
  const spec = {
    schemaVersion: 1 as const,
    seed: boundedInteger(r.seed, 0, 4294967295),
    rows: boundedInteger(r.rows, 8, 20),
    clock: r.clock,
    profile: r.profile,
  };
  const generated = generateSyntheticFixture({
    kind: "synthetic",
    fixtureVersion: 1,
    seed: spec.seed,
    rows: spec.rows,
    profile: "orders-edge-cases",
  });
  const day = spec.clock.slice(0, 10);
  const second =
    time.getUTCHours() * 3600 +
    time.getUTCMinutes() * 60 +
    time.getUTCSeconds();
  const orders = generated.orders.map((order) => ({
    ...order,
    tenantId: (order.customerId % 2) + 1,
    reference:
      order.id % 5 === 0
        ? null
        : spec.profile === "duplicate-reference" && order.id <= 2
          ? "duplicate"
          : "synthetic-" + order.id,
  }));
  // Monetary values are exact signed integer minor units, never binary floats.
  const setup = [
    {
      kind: "create-table",
      table: "m3_tenants",
      columns: [field("id", "integer", false, true)],
    },
    {
      kind: "create-table",
      table: "m3_orders",
      columns: [
        field("id", "integer", false, true),
        field("tenant_id"),
        field("amount_cents"),
        field("reference", "text", true),
        field("created_day", "text"),
        field("created_second"),
      ],
      foreignKeys: [
        foreignKey("m3_order_tenant_fk", "tenant_id", "m3_tenants"),
      ],
    },
    {
      kind: "create-table",
      table: "m3_payments",
      columns: [
        field("id", "integer", false, true),
        field("order_id"),
        field("amount_cents"),
      ],
      foreignKeys: [foreignKey("m3_payment_order_fk", "order_id", "m3_orders")],
    },
    insert("m3_tenants", ["id"], [1]),
    insert("m3_tenants", ["id"], [2]),
    ...orders.map((o) =>
      insert(
        "m3_orders",
        [
          "id",
          "tenant_id",
          "amount_cents",
          "reference",
          "created_day",
          "created_second",
        ],
        [o.id, o.tenantId, o.amountCents, o.reference, day, second],
      ),
    ),
    ...orders.map((o) =>
      insert(
        "m3_payments",
        ["id", "order_id", "amount_cents"],
        [o.id, o.id, o.amountCents],
      ),
    ),
  ];
  const total = orders.reduce((sum, o) => sum + o.amountCents, 0);
  const checks = [
    { id: "m3_tenants", kind: "count", table: "m3_tenants", expected: 2 },
    {
      id: "m3_orders",
      kind: "count",
      table: "m3_orders",
      expected: orders.length,
    },
    {
      id: "m3_payments",
      kind: "count",
      table: "m3_payments",
      expected: orders.length,
    },
    {
      id: "m3_order_sum",
      kind: "sum",
      table: "m3_orders",
      column: "amount_cents",
      expected: total,
    },
    {
      id: "m3_payment_sum",
      kind: "sum",
      table: "m3_payments",
      column: "amount_cents",
      expected: total,
    },
    {
      id: "m3_order_orphans",
      kind: "orphan-count",
      table: "m3_orders",
      column: "tenant_id",
      targetTable: "m3_tenants",
      targetColumn: "id",
      expected: 0,
    },
    {
      id: "m3_payment_orphans",
      kind: "orphan-count",
      table: "m3_payments",
      column: "order_id",
      targetTable: "m3_orders",
      targetColumn: "id",
      expected: 0,
    },
    {
      id: "m3_null_references",
      kind: "null-count",
      table: "m3_orders",
      column: "reference",
      expected: orders.filter((o) => o.reference === null).length,
    },
    {
      id: "m3_duplicate_references",
      kind: "duplicate-count",
      table: "m3_orders",
      column: "reference",
      expected: spec.profile === "duplicate-reference" ? 1 : 0,
    },
    {
      id: "m3_amount_range",
      kind: "out-of-range",
      table: "m3_orders",
      column: "amount_cents",
      min: 0,
      max: 1000000,
      expected: 0,
    },
  ];
  // The compiler's values are ASCII, so string length is the exact UTF-8 size.
  const bytes = JSON.stringify(setup).length;
  const rows = 2 + orders.length * 2;
  if (rows > 42 || bytes > 32768) throw Error("RELATIONAL_FIXTURE_BUDGET");
  return {
    setup,
    checks,
    manifest: {
      ...spec,
      materializedRows: rows,
      programBytes: bytes,
      precision: "integer-minor-units-2" as const,
      source: "synthetic-only" as const,
      exclusions: ["production-rows", "dumps", "credentials", "pii"],
    },
  };
}
