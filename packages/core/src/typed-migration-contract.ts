import { exactRecord, boundedInteger } from "./rehearsal-contract.js";
export const typedMigrationPolicy = "postgres16-typed-fixture-v1";
export const operationKinds = [
  "add-reference",
  "backfill-reference",
  "require-reference",
  "add-index",
  "drop-index",
  "relax-reference",
  "drop-reference",
  "add-status",
  "backfill-status",
  "require-status",
  "relax-status",
  "drop-status",
  "add-amount-check",
  "validate-amount-check",
  "drop-amount-check",
] as const;
export type OperationKind = (typeof operationKinds)[number];
export type TypedOperation = { kind: OperationKind };
export type TransactionGroup = {
  operations: TypedOperation[];
  mode: "commit" | "rollback";
  expected: "success" | "constraint-failure";
};
function invalid(): never {
  throw new Error("INVALID_TYPED_MIGRATION");
}
function choose<T extends string>(v: unknown, choices: readonly T[]): T {
  if (typeof v !== "string" || !choices.includes(v as T)) return invalid();
  return v as T;
}
export function parseTypedMigration(value: unknown) {
  const r = exactRecord(value, ["schemaVersion", "kind", "groups"]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "typed-fixture-migration" ||
    !Array.isArray(r.groups) ||
    r.groups.length < 1 ||
    r.groups.length > 16
  )
    return invalid();
  let total = 0;
  const groups = r.groups.map((raw): TransactionGroup => {
    const g = exactRecord(raw, ["operations", "mode", "expected"]);
    if (
      !Array.isArray(g.operations) ||
      g.operations.length < 1 ||
      g.operations.length > 16
    )
      return invalid();
    total += g.operations.length;
    if (total > 64) return invalid();
    const operations = g.operations.map((v) => {
      const op = exactRecord(v, ["kind"]);
      return { kind: choose(op.kind, operationKinds) };
    });
    const mode = choose(g.mode, ["commit", "rollback"] as const),
      expected = choose(g.expected, ["success", "constraint-failure"] as const);
    if (expected === "constraint-failure" && mode !== "rollback")
      return invalid();
    return { operations, mode, expected };
  });
  return {
    schemaVersion: 1 as const,
    kind: "typed-fixture-migration" as const,
    groups,
  };
}
export type TypedMigration = ReturnType<typeof parseTypedMigration>;
export function groupNumber(n: unknown) {
  return boundedInteger(n, 1, 16);
}
