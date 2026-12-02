import { exactRecord, sha256, boundedInteger } from "./rehearsal-contract.js";
import { runtimeRunId } from "./runtime-journal.js";
export const typedJournalLimit = 32;
const phases = [
  "setup-intent",
  "setup-observed",
  "group-intent",
  "group-observed",
  "terminal",
] as const;
const results = ["PASS", "FAIL", "BLOCKED", "INCONCLUSIVE"] as const;
const outcomes = [
  "COMMITTED",
  "ROLLED_BACK",
  "EXPECTED_FAILURE",
  "FAIL",
  "BLOCKED",
  "INCONCLUSIVE",
] as const;
type Result = (typeof results)[number];
type Outcome = (typeof outcomes)[number];
export type TypedCheckpoint = {
  phase: (typeof phases)[number];
  ordinal: number;
  statementSha256: string | null;
  beforeSha256: string | null;
  afterSha256: string | null;
  outcome: Outcome | null;
  result: Result | null;
};
const digest = (v: unknown) => (v === null ? null : sha256(v));
function invalid(): never {
  throw new Error("INVALID_TYPED_EXECUTION_JOURNAL");
}
function choose<T extends string>(v: unknown, values: readonly T[]): T {
  if (typeof v !== "string" || !values.includes(v as T)) return invalid();
  return v as T;
}
export function parseTypedCheckpoint(raw: unknown): TypedCheckpoint {
  const r = exactRecord(raw, [
    "phase",
    "ordinal",
    "statementSha256",
    "beforeSha256",
    "afterSha256",
    "outcome",
    "result",
  ]);
  const c = {
    phase: choose(r.phase, phases),
    ordinal: boundedInteger(r.ordinal, 0, 6),
    statementSha256: digest(r.statementSha256),
    beforeSha256: digest(r.beforeSha256),
    afterSha256: digest(r.afterSha256),
    outcome: r.outcome === null ? null : choose(r.outcome, outcomes),
    result: r.result === null ? null : choose(r.result, results),
  };
  if (
    c.phase === "setup-intent" &&
    (c.ordinal !== 0 ||
      !c.statementSha256 ||
      c.beforeSha256 ||
      c.afterSha256 ||
      c.outcome ||
      c.result)
  )
    return invalid();
  if (
    c.phase === "setup-observed" &&
    (c.ordinal !== 0 ||
      !c.statementSha256 ||
      c.beforeSha256 ||
      !c.afterSha256 ||
      c.outcome ||
      c.result !== "PASS")
  )
    return invalid();
  if (
    c.phase === "group-intent" &&
    (!c.ordinal ||
      !c.statementSha256 ||
      !c.beforeSha256 ||
      c.afterSha256 ||
      c.outcome ||
      c.result)
  )
    return invalid();
  if (
    c.phase === "group-observed" &&
    (!c.ordinal ||
      !c.statementSha256 ||
      !c.beforeSha256 ||
      !c.outcome ||
      !c.result ||
      (c.result === "PASS" && !c.afterSha256))
  )
    return invalid();
  if (
    c.phase === "group-observed" &&
    c.result === "PASS" &&
    !["COMMITTED", "ROLLED_BACK", "EXPECTED_FAILURE"].includes(c.outcome!)
  )
    return invalid();
  if (
    c.phase === "group-observed" &&
    c.result === "PASS" &&
    c.outcome !== "COMMITTED" &&
    c.beforeSha256 !== c.afterSha256
  )
    return invalid();
  if (
    c.phase === "terminal" &&
    (c.ordinal !== 0 ||
      c.statementSha256 ||
      c.beforeSha256 ||
      c.afterSha256 ||
      c.outcome ||
      !c.result)
  )
    return invalid();
  return c;
}
export type TypedJournalBinding = {
  programSha256: string;
  parentRunId: string | null;
  configSha256: string | null;
  targetSha256: string | null;
  executionSha256: string | null;
};
export function parseTypedBinding(raw: unknown): TypedJournalBinding {
  const r = exactRecord(raw, [
    "programSha256",
    "parentRunId",
    "configSha256",
    "targetSha256",
    "executionSha256",
  ]);
  const b = {
    programSha256: sha256(r.programSha256),
    parentRunId: r.parentRunId === null ? null : runtimeRunId(r.parentRunId),
    configSha256: digest(r.configSha256),
    targetSha256: digest(r.targetSha256),
    executionSha256: digest(r.executionSha256),
  };
  if (
    b.parentRunId === null
      ? [b.configSha256, b.targetSha256, b.executionSha256].some(Boolean)
      : ![b.configSha256, b.targetSha256, b.executionSha256].every(Boolean)
  )
    return invalid();
  return b;
}
export function parseTypedJournalEntry(raw: unknown) {
  const r = exactRecord(raw, [
    "schemaVersion",
    "kind",
    "runId",
    "seq",
    "previousSha256",
    "binding",
    "checkpoint",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "typed-execution-checkpoint")
    return invalid();
  return {
    schemaVersion: 1 as const,
    kind: "typed-execution-checkpoint" as const,
    runId: runtimeRunId(r.runId),
    seq: boundedInteger(r.seq, 1, typedJournalLimit),
    previousSha256: digest(r.previousSha256),
    binding: parseTypedBinding(r.binding),
    checkpoint: parseTypedCheckpoint(r.checkpoint),
  };
}
export function inspectTypedJournal(
  records: readonly { entry: unknown; sha256: string }[],
) {
  if (!records.length || records.length > typedJournalLimit) return invalid();
  let prior: ReturnType<typeof parseTypedJournalEntry> | undefined,
    lastHash: string | null = null,
    completed = 0,
    setup = false,
    failed = false,
    pending = false;
  let snapshot: string | null = null;
  const outcomesObserved: Outcome[] = [];
  for (const [i, row] of records.entries()) {
    const e = parseTypedJournalEntry(row.entry),
      c = e.checkpoint,
      h = sha256(row.sha256),
      p = prior?.checkpoint;
    if (
      e.seq !== i + 1 ||
      e.previousSha256 !== lastHash ||
      (prior &&
        (prior.runId !== e.runId ||
          JSON.stringify(prior.binding) !== JSON.stringify(e.binding) ||
          p?.phase === "terminal"))
    )
      return invalid();
    if (!p) {
      if (c.phase !== "setup-intent") return invalid();
      pending = true;
    } else if (c.phase === "setup-observed") {
      if (p.phase !== "setup-intent" || p.statementSha256 !== c.statementSha256)
        return invalid();
      setup = true;
      pending = false;
      snapshot = c.afterSha256;
    } else if (c.phase === "group-intent") {
      if (
        !setup ||
        failed ||
        pending ||
        c.ordinal !== completed + 1 ||
        c.beforeSha256 !== snapshot
      )
        return invalid();
      pending = true;
    } else if (c.phase === "group-observed") {
      if (
        p.phase !== "group-intent" ||
        c.ordinal !== p.ordinal ||
        c.statementSha256 !== p.statementSha256 ||
        c.beforeSha256 !== p.beforeSha256
      )
        return invalid();
      pending = false;
      outcomesObserved.push(c.outcome!);
      if (c.result === "PASS") {
        completed++;
        snapshot = c.afterSha256;
      } else failed = true;
    } else if (c.phase === "terminal") {
      if (
        c.result === "PASS" &&
        (!setup || pending || failed || completed !== 6)
      )
        return invalid();
    } else return invalid();
    prior = e;
    lastHash = h;
  }
  const last = prior!.checkpoint;
  return {
    kind: "typed-execution-review" as const,
    runId: prior!.runId,
    binding: prior!.binding,
    chainSha256: lastHash!,
    entries: records.length,
    completed,
    setupObserved: setup,
    interrupted: last.phase !== "terminal",
    uncertain: pending || last.result === "INCONCLUSIVE",
    claimedResult: last.phase === "terminal" ? last.result! : "INCONCLUSIVE",
    outcomes: outcomesObserved,
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
    resumeAuthorized: false as const,
    provenance: "local-unverified" as const,
  };
}
