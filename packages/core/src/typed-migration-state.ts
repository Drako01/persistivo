import type { OperationKind } from "./typed-migration-contract.js";
export type ColumnState =
  | "absent"
  | "nullable-empty"
  | "nullable-filled"
  | "required";
export type ConstraintState = "absent" | "not-valid" | "validated";
export type FixtureState = {
  reference: ColumnState;
  status: ColumnState;
  index: boolean;
  amountCheck: ConstraintState;
};
export type Transition =
  | { ok: true; state: FixtureState }
  | { ok: false; reason: "PRECONDITION" | "CONSTRAINT_FAILURE" };
export function initialFixtureState(): FixtureState {
  return {
    reference: "absent",
    status: "absent",
    index: false,
    amountCheck: "absent",
  };
}
export function transition(s: FixtureState, kind: OperationKind): Transition {
  const next = { ...s };
  const bad = (
    reason: "PRECONDITION" | "CONSTRAINT_FAILURE" = "PRECONDITION",
  ): Transition => ({ ok: false, reason });
  switch (kind) {
    case "add-reference":
      if (s.reference !== "absent") return bad();
      next.reference = "nullable-empty";
      break;
    case "backfill-reference":
      if (s.reference !== "nullable-empty") return bad();
      next.reference = "nullable-filled";
      break;
    case "require-reference":
      if (s.reference === "nullable-empty") return bad("CONSTRAINT_FAILURE");
      if (s.reference !== "nullable-filled") return bad();
      next.reference = "required";
      break;
    case "relax-reference":
      if (s.reference !== "required") return bad();
      next.reference = "nullable-filled";
      break;
    case "drop-reference":
      if (s.reference === "absent" || s.index) return bad();
      next.reference = "absent";
      break;
    case "add-index":
      if (s.index || s.reference === "absent") return bad();
      next.index = true;
      break;
    case "drop-index":
      if (!s.index) return bad();
      next.index = false;
      break;
    case "add-status":
      if (s.status !== "absent") return bad();
      next.status = "nullable-empty";
      break;
    case "backfill-status":
      if (s.status !== "nullable-empty") return bad();
      next.status = "nullable-filled";
      break;
    case "require-status":
      if (s.status === "nullable-empty") return bad("CONSTRAINT_FAILURE");
      if (s.status !== "nullable-filled") return bad();
      next.status = "required";
      break;
    case "relax-status":
      if (s.status !== "required") return bad();
      next.status = "nullable-filled";
      break;
    case "drop-status":
      if (s.status === "absent") return bad();
      next.status = "absent";
      break;
    case "add-amount-check":
      if (s.amountCheck !== "absent") return bad();
      next.amountCheck = "not-valid";
      break;
    case "validate-amount-check":
      if (s.amountCheck !== "not-valid") return bad();
      next.amountCheck = "validated";
      break;
    case "drop-amount-check":
      if (s.amountCheck === "absent") return bad();
      next.amountCheck = "absent";
      break;
  }
  return { ok: true, state: next };
}
export function fixtureMetrics(state: FixtureState) {
  return {
    rows: 4,
    amountTotal: 100,
    referenceNulls:
      state.reference === "absent"
        ? null
        : state.reference === "nullable-empty"
          ? 4
          : 0,
    statusNulls:
      state.status === "absent"
        ? null
        : state.status === "nullable-empty"
          ? 4
          : 0,
    columns:
      2 +
      Number(state.reference !== "absent") +
      Number(state.status !== "absent"),
    indexes: 1 + Number(state.index),
    constraints: 1 + Number(state.amountCheck !== "absent"),
  };
}
