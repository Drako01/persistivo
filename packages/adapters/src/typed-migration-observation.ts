import { parseStrictJson } from "../../core/src/strict-json.js";
import { type FixtureState } from "../../core/src/typed-migration-state.js";
import { hash } from "./runtime-preflight.js";
function value(s: FixtureState["reference"], filled: string) {
  return s === "absent" || s === "nullable-empty" ? null : filled;
}
export function expectedSnapshot(s: FixtureState) {
  const columns = [
    ["amount", "NO"],
    ["id", "NO"],
  ];
  if (s.reference !== "absent")
    columns.push(["reference", s.reference === "required" ? "NO" : "YES"]);
  if (s.status !== "absent")
    columns.push(["status", s.status === "required" ? "NO" : "YES"]);
  const indexes = ["orders_pkey"];
  if (s.index) indexes.push("typed_reference_idx");
  const constraints: [string, boolean][] = [["orders_pkey", true]];
  if (s.amountCheck !== "absent")
    constraints.push(["typed_amount_check", s.amountCheck === "validated"]);
  return {
    rows: [1, 2, 3, 4].map((id) => [
      id,
      id * 10,
      value(s.reference, "synthetic"),
      value(s.status, "pending"),
    ]),
    columns,
    indexes,
    constraints,
  };
}
export function observeTypedSnapshot(raw: string, state: FixtureState) {
  if (Buffer.byteLength(raw) > 16384) throw new Error("TYPED_SNAPSHOT_LIMIT");
  const value = parseStrictJson(raw);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_TYPED_SNAPSHOT");
  const r = value as Record<string, unknown>,
    expected = expectedSnapshot(state);
  if (
    Object.keys(r).sort().join(",") !== "columns,constraints,indexes,rows" ||
    Object.entries(expected).some(
      ([k, v]) => JSON.stringify(r[k]) !== JSON.stringify(v),
    )
  )
    throw new Error("TYPED_SNAPSHOT_MISMATCH");
  return {
    sha256: hash(JSON.stringify(expected)),
    rows: expected.rows.length,
    columns: expected.columns.length,
    indexes: expected.indexes.length,
    constraints: expected.constraints.length,
  };
}
