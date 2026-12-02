import {
  boundedInteger,
  exactRecord,
  syntheticFixture,
} from "./rehearsal-contract.js";
import { parseIntegrityCase } from "./integrity-contract.js";

export const recoveryModes = [
  "transactional-rollback",
  "authored-down",
  "backup-restore",
  "forward-recovery",
  "expand-contract",
] as const;
type RecoveryMode = (typeof recoveryModes)[number];
type FailureKind =
  | "none"
  | "statement-error"
  | "partial-commit"
  | "interruption";
function invalid(): never {
  throw new Error("INVALID_RECOVERY_CONTRACT");
}
export function parseRecoveryCase(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "fixture",
    "migration",
    "failure",
    "recovery",
    "assertions",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "synthetic-recovery-case")
    return invalid();
  const fixture = syntheticFixture(r.fixture);
  const primary = parseIntegrityCase({
    schemaVersion: 1,
    kind: "synthetic-integrity-case",
    fixture,
    mutations: r.migration,
    assertions: r.assertions,
  });
  if (primary.mutations.length === 0) return invalid();
  const f = exactRecord(r.failure, ["kind", "after"]);
  if (
    f.kind !== "none" &&
    f.kind !== "statement-error" &&
    f.kind !== "partial-commit" &&
    f.kind !== "interruption"
  )
    return invalid();
  const kind: FailureKind = f.kind;
  if (kind === "none" && f.after !== null) return invalid();
  const after =
    kind === "none"
      ? null
      : boundedInteger(
          f.after,
          kind === "partial-commit" ? 1 : 0,
          primary.mutations.length - 1,
        );
  const rec = exactRecord(r.recovery, ["mode", "mutations", "retireLegacy"]);
  if (
    typeof rec.mode !== "string" ||
    !recoveryModes.includes(rec.mode as RecoveryMode) ||
    typeof rec.retireLegacy !== "boolean"
  )
    return invalid();
  const mode = rec.mode as RecoveryMode;
  const secondary = parseIntegrityCase({
    schemaVersion: 1,
    kind: "synthetic-integrity-case",
    fixture,
    mutations: rec.mutations,
    assertions: r.assertions,
  });
  if (primary.mutations.length + secondary.mutations.length > 100)
    return invalid();
  if (
    mode === "transactional-rollback" &&
    (kind !== "statement-error" || secondary.mutations.length !== 0)
  )
    return invalid();
  if (mode === "backup-restore" && secondary.mutations.length !== 0)
    return invalid();
  if (
    (mode === "authored-down" ||
      mode === "forward-recovery" ||
      mode === "expand-contract") &&
    secondary.mutations.length === 0
  )
    return invalid();
  if (mode === "expand-contract" && kind !== "none") return invalid();
  if (mode !== "expand-contract" && rec.retireLegacy) return invalid();
  return {
    schemaVersion: 1 as const,
    kind: "synthetic-recovery-case" as const,
    fixture,
    migration: primary.mutations,
    failure: { kind, after },
    recovery: {
      mode,
      mutations: secondary.mutations,
      retireLegacy: rec.retireLegacy,
    },
    assertions: primary.assertions,
  };
}
