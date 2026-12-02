import {
  boundedInteger,
  exactRecord,
  syntheticFixture,
} from "./rehearsal-contract.js";

export const integrityVersion = 1;
const operations = [
  "drop-order",
  "duplicate-order",
  "orphan-order",
  "alter-amount",
  "clear-reference",
  "backfill-references",
  "mark-paid",
  "mark-pending",
  "mark-cancelled",
  "drop-customer",
] as const;
type Operation = (typeof operations)[number];
export type Mutation = { kind: Operation; id: number | null };
export type Assertion =
  | { id: string; kind: "row-count-unchanged"; table: "orders" | "customers" }
  | {
      id: string;
      kind:
        | "null-count"
        | "empty-count"
        | "duplicate-count"
        | "foreign-key-violations"
        | "backfill-complete";
      equals: number;
    }
  | {
      id: string;
      kind: "range-violations";
      min: number;
      max: number;
      equals: number;
    }
  | {
      id: string;
      kind: "aggregate-unchanged";
      aggregate: "sum" | "min" | "max";
    }
  | { id: string; kind: "identity-preserved"; table: "orders" | "customers" }
  | {
      id: string;
      kind: "selected-values-unchanged";
      column: "amountCents" | "customerId" | "reference" | "status";
    }
  | {
      id: string;
      kind: "status-transition";
      from: "pending" | "paid" | "cancelled";
      to: "pending" | "paid" | "cancelled";
      equals: number;
    };
function invalid(): never {
  throw new Error("INVALID_INTEGRITY_CONTRACT");
}
function choose<T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T))
    return invalid();
  return value as T;
}
const status = (v: unknown) =>
  choose(v, ["pending", "paid", "cancelled"] as const);
function parseAssertion(value: unknown): Assertion {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return invalid();
  const a = value as Record<string, unknown>,
    id = a.id;
  if (typeof id !== "string" || !/^A[0-9]{3}$/.test(id)) return invalid();
  switch (a.kind) {
    case "row-count-unchanged":
    case "identity-preserved":
      exactRecord(a, ["id", "kind", "table"]);
      return {
        id,
        kind: a.kind,
        table: choose(a.table, ["orders", "customers"] as const),
      };
    case "null-count":
    case "empty-count":
    case "duplicate-count":
    case "foreign-key-violations":
    case "backfill-complete":
      exactRecord(a, ["id", "kind", "equals"]);
      return { id, kind: a.kind, equals: boundedInteger(a.equals, 0, 10100) };
    case "range-violations": {
      exactRecord(a, ["id", "kind", "min", "max", "equals"]);
      const min = boundedInteger(a.min, -1000000, 2000000),
        max = boundedInteger(a.max, min, 2000000);
      return {
        id,
        kind: a.kind,
        min,
        max,
        equals: boundedInteger(a.equals, 0, 10100),
      };
    }
    case "aggregate-unchanged":
      exactRecord(a, ["id", "kind", "aggregate"]);
      return {
        id,
        kind: a.kind,
        aggregate: choose(a.aggregate, ["sum", "min", "max"] as const),
      };
    case "selected-values-unchanged":
      exactRecord(a, ["id", "kind", "column"]);
      return {
        id,
        kind: a.kind,
        column: choose(a.column, [
          "amountCents",
          "customerId",
          "reference",
          "status",
        ] as const),
      };
    case "status-transition":
      exactRecord(a, ["id", "kind", "from", "to", "equals"]);
      return {
        id,
        kind: a.kind,
        from: status(a.from),
        to: status(a.to),
        equals: boundedInteger(a.equals, 0, 10100),
      };
    default:
      return invalid();
  }
}
export function parseIntegrityCase(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "fixture",
    "mutations",
    "assertions",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "synthetic-integrity-case")
    return invalid();
  const fixture = syntheticFixture(r.fixture);
  if (
    !Array.isArray(r.mutations) ||
    r.mutations.length > 100 ||
    !Array.isArray(r.assertions) ||
    r.assertions.length < 1 ||
    r.assertions.length > 100
  )
    return invalid();
  const mutations = r.mutations.map((v): Mutation => {
    const m = exactRecord(v, ["kind", "id"]),
      kind = choose(m.kind, operations);
    if (kind === "backfill-references") {
      if (m.id !== null) return invalid();
      return { kind, id: null };
    }
    const max =
      kind === "drop-customer"
        ? Math.max(2, Math.ceil(fixture.rows / 4))
        : fixture.rows;
    return { kind, id: boundedInteger(m.id, 1, max) };
  });
  const assertions = r.assertions.map(parseAssertion);
  if (new Set(assertions.map((a) => a.id)).size !== assertions.length)
    return invalid();
  return {
    schemaVersion: 1 as const,
    kind: "synthetic-integrity-case" as const,
    fixture,
    mutations,
    assertions,
  };
}
