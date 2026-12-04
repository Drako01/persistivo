import { createHash } from "node:crypto";
import { canonicalProjection } from "../dist/packages/core/src/integrity-projection.js";

const field = (name, type = "integer", nullable = false, primary = false) => ({
  name,
  type,
  nullable,
  primary,
});
const count = (id, expected = 1) => ({
  id,
  kind: "count",
  table: "orders",
  expected,
});
const nulls = (id, column, expected) => ({
  id,
  kind: "null-count",
  table: "orders",
  column,
  expected,
});
export function projection(id, fields, values) {
  const scope = {
    schemaVersion: 1,
    table: "orders",
    keys: ["id"],
    fields,
    collation: "utf8-binary",
    maxRows: 1024,
    maxBytes: 1048576,
    expectedSha256: "0".repeat(64),
  };
  const rows = values.map((row) =>
    row.map((value, i) =>
      value === null
        ? "N"
        : (fields[i].type === "integer"
            ? "I"
            : fields[i].type === "decimal-2"
              ? "D"
              : "T") + Buffer.from(String(value)).toString("hex"),
    ),
  );
  const observed = canonicalProjection(scope, rows);
  if (observed.result !== "OBSERVED") throw Error("FIXTURE_PROJECTION_INVALID");
  return {
    id,
    kind: "projection-digest",
    table: scope.table,
    keys: scope.keys,
    fields,
    expected: 0,
    expectedSha256: createHash("sha256")
      .update(observed.canonical)
      .digest("hex"),
  };
}
export const baseFields = [
  { name: "id", type: "integer" },
  { name: "amount", type: "integer" },
];
export function m4Plan(engine, version) {
  const add = {
    kind: "add-column",
    table: "orders",
    column: field("currency", "text", true),
  };
  const fill = {
    kind: "backfill-null",
    table: "orders",
    column: "currency",
    value: "ARS",
  };
  const core = projection("preserved", baseFields, [[1, 10]]);
  return {
    schemaVersion: 1,
    engine,
    version,
    setup: [
      {
        kind: "create-table",
        table: "orders",
        columns: [field("id", "integer", false, true), field("amount")],
      },
      {
        kind: "insert",
        table: "orders",
        columns: ["id", "amount"],
        values: [1, 10],
      },
    ],
    up: [add, { ...fill }, { ...fill }],
    down: [{ kind: "drop-column", table: "orders", column: "currency" }],
    forward: [structuredClone(add), { ...fill }],
    beforeChecks: [count("rows"), core],
    afterChecks: [
      count("rows"),
      core,
      nulls("filled", "currency", 0),
      {
        id: "total",
        kind: "exact-aggregate",
        table: "orders",
        column: "amount",
        aggregate: "sum",
        precision: "integer",
        value: "10",
        nulls: "reject",
        expected: 0,
      },
    ],
    m4: {
      schemaVersion: 1,
      independentRestore: true,
      checkpoints: [
        {
          id: "pre",
          stage: "up",
          after: 0,
          checks: [
            count("pre_rows"),
            {
              id: "contended",
              kind: "lock-contention",
              table: "orders",
              column: "id",
              value: 1,
              expected: 1,
              timeoutMs: engine === "sqlite" ? 100 : 1000,
            },
          ],
        },
        {
          id: "expanded",
          stage: "up",
          after: 1,
          checks: [nulls("before_fill", "currency", 1)],
        },
        {
          id: "filled",
          stage: "up",
          after: 2,
          checks: [nulls("pass_one", "currency", 0)],
        },
        {
          id: "repeated",
          stage: "up",
          after: 3,
          checks: [nulls("pass_two", "currency", 0)],
        },
      ],
      idempotence: { first: "filled", second: "repeated" },
    },
  };
}
export function expandContractPlan(engine, version) {
  const p = m4Plan(engine, version);
  p.up = [
    ...p.up,
    {
      kind: "add-column",
      table: "orders",
      column: field("future", "text", true),
    },
    { kind: "drop-column", table: "orders", column: "amount" },
  ];
  p.down = [];
  p.forward = [];
  p.afterChecks = [count("rows"), nulls("filled", "currency", 0)];
  p.m4.checkpoints.push({
    id: "gate",
    stage: "up",
    after: 4,
    checks: [
      projection("legacy", baseFields, [[1, 10]]),
      projection(
        "modern",
        [
          { name: "id", type: "integer" },
          { name: "currency", type: "text" },
        ],
        [[1, "ARS"]],
      ),
    ],
  });
  p.m4.expandContract = {
    expand: "expanded",
    coexist: "filled",
    backfill: "repeated",
    contract: "gate",
    legacy: ["legacy"],
    modern: ["modern"],
    windowSeconds: 300,
    retireLegacy: true,
  };
  return p;
}

export const backupFaults = [
  { kind: "archive-corruption" },
  { kind: "archive-truncation" },
  { kind: "storage-budget" },
  { kind: "target-mismatch" },
  { kind: "restore-incomplete", table: "orders", key: "id", value: 1 },
];
