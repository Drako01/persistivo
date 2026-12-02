import type { TypedCheckpoint } from "../../core/src/typed-execution-journal.js";
import { planTypedMigration } from "../../core/src/typed-migration-plan.js";
import {
  classifyGroupOutcome,
  reconcileGroupObservation,
  type CommandOutcome,
} from "../../core/src/typed-migration-outcome.js";
import {
  compileTypedGroup,
  snapshotSql,
  typedSetup,
} from "./typed-migration-sql.js";
import { observeTypedSnapshot } from "./typed-migration-observation.js";
import { hash } from "./runtime-preflight.js";
import { initialFixtureState } from "../../core/src/typed-migration-state.js";
// Fixed in-code program only. Not read from workspace files. The injected transport is
// used solely by the isolated integration harness, never by the extension or public CLI.
const g = (
  mode: "commit" | "rollback",
  expected: "success" | "constraint-failure",
  kinds: readonly string[],
) => ({ mode, expected, operations: kinds.map((kind) => ({ kind })) });
export const qualificationProgram = () => ({
  schemaVersion: 1,
  kind: "typed-fixture-migration",
  groups: [
    g("rollback", "constraint-failure", ["add-reference", "require-reference"]),
    g("commit", "success", [
      "add-reference",
      "backfill-reference",
      "require-reference",
      "add-index",
    ]),
    g("rollback", "success", [
      "add-status",
      "backfill-status",
      "require-status",
    ]),
    g("commit", "success", [
      "add-status",
      "backfill-status",
      "require-status",
      "add-amount-check",
      "validate-amount-check",
    ]),
    g("rollback", "success", [
      "drop-index",
      "relax-reference",
      "drop-reference",
    ]),
    g("commit", "success", [
      "drop-index",
      "relax-reference",
      "drop-reference",
      "relax-status",
      "drop-status",
      "drop-amount-check",
    ]),
  ],
});
export type QualificationTransport = {
  query: (fixedSql: string) => Promise<string>;
  execute: (fixedSql: string) => Promise<CommandOutcome>;
};
type Check = {
  ordinal: number;
  statementSha256: string;
  beforeSha256: string | null;
  afterSha256: string | null;
  outcome: string;
  result: "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE";
};
export function typedReviewProgram() {
  const plan = planTypedMigration(qualificationProgram());
  return {
    setup: typedSetup,
    initialSnapshot: snapshotSql(initialFixtureState()),
    groups: plan.groups.map((g) => ({
      ordinal: g.ordinal,
      statement: compileTypedGroup(g),
      before: snapshotSql(g.before),
      after: snapshotSql(g.after),
      expected: g.expected,
    })),
  };
}
export function typedProgramSha256() {
  return hash(JSON.stringify(typedReviewProgram()));
}
export async function qualifyTypedFixture(
  transport: QualificationTransport,
  sink?: (checkpoint: TypedCheckpoint) => Promise<void>,
) {
  const plan = planTypedMigration(qualificationProgram()),
    checks: Check[] = [];
  let journalPersisted = !!sink;
  const report = {
    kind: "typed-fixture-qualification" as const,
    policy: plan.policy,
    programSha256: typedProgramSha256(),
    checks,
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    userMigrationsExecuted: false as const,
  };
  const emit = async (c: TypedCheckpoint) => {
    if (!sink) return;
    try {
      await sink(c);
    } catch {
      journalPersisted = false;
      throw new Error("TYPED_JOURNAL_WRITE_FAILED");
    }
  };
  const finish = async (
    result: "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE",
  ) => {
    try {
      await emit({
        phase: "terminal",
        ordinal: 0,
        statementSha256: null,
        beforeSha256: null,
        afterSha256: null,
        outcome: null,
        result,
      });
    } catch {
      result = "INCONCLUSIVE";
    }
    return { ...report, result, journalPersisted };
  };
  if (plan.blocked)
    return { ...report, result: "BLOCKED" as const, journalPersisted: false };
  try {
    const setupHash = hash(typedSetup);
    await emit({
      phase: "setup-intent",
      ordinal: 0,
      statementSha256: setupHash,
      beforeSha256: null,
      afterSha256: null,
      outcome: null,
      result: null,
    });
    if ((await transport.query(typedSetup)) !== "") return finish("FAIL");
    const snap = observeTypedSnapshot(
      await transport.query(snapshotSql(initialFixtureState())),
      initialFixtureState(),
    );
    await emit({
      phase: "setup-observed",
      ordinal: 0,
      statementSha256: setupHash,
      beforeSha256: null,
      afterSha256: snap.sha256,
      outcome: null,
      result: "PASS",
    });
  } catch {
    return finish("INCONCLUSIVE");
  }
  for (const group of plan.groups) {
    const statement = compileTypedGroup(group);
    const entry: Check = {
      ordinal: group.ordinal,
      statementSha256: hash(statement),
      beforeSha256: null,
      afterSha256: null,
      outcome: "NOT_RUN",
      result: "INCONCLUSIVE",
    };
    checks.push(entry);
    try {
      entry.beforeSha256 = observeTypedSnapshot(
        await transport.query(snapshotSql(group.before)),
        group.before,
      ).sha256;
    } catch {
      entry.result = "BLOCKED";
      return finish("BLOCKED");
    }
    try {
      await emit({
        phase: "group-intent",
        ordinal: entry.ordinal,
        statementSha256: entry.statementSha256,
        beforeSha256: entry.beforeSha256,
        afterSha256: null,
        outcome: null,
        result: null,
      });
    } catch {
      return finish("INCONCLUSIVE");
    }
    let outcome: CommandOutcome;
    try {
      outcome = await transport.execute(statement);
    } catch {
      outcome = { kind: "unknown" };
    }
    const classified = classifyGroupOutcome(group, outcome);
    entry.outcome = classified;
    if (
      classified === "INCONCLUSIVE" ||
      classified === "FAIL" ||
      classified === "BLOCKED"
    )
      entry.result = classified;
    else {
      let raw: string;
      try {
        raw = await transport.query(snapshotSql(group.after));
      } catch {
        return finish("INCONCLUSIVE");
      }
      try {
        entry.afterSha256 = observeTypedSnapshot(raw, group.after).sha256;
        entry.result = reconcileGroupObservation(classified, true);
      } catch {
        entry.result = "FAIL";
      }
    }
    try {
      await emit({
        phase: "group-observed",
        ordinal: entry.ordinal,
        statementSha256: entry.statementSha256,
        beforeSha256: entry.beforeSha256,
        afterSha256: entry.afterSha256,
        outcome: classified,
        result: entry.result,
      });
    } catch {
      return finish("INCONCLUSIVE");
    }
    if (entry.result !== "PASS") return finish(entry.result);
  }
  return finish("PASS");
}
