import { statementProgram } from "./statement-program.js";
import { observeTypedSnapshot } from "./typed-migration-observation.js";
import type { CommandOutcome } from "../../core/src/typed-migration-outcome.js";
import type { StatementEvent } from "../../core/src/statement-journal.js";
// Private qualification harness only, never a workspace or CLI SQL runner.
export type FixedSession = {
  execute: (sql: string) => Promise<CommandOutcome>;
  close: () => Promise<boolean>;
};
export type FixedTransport = {
  open: () => Promise<FixedSession>;
  snapshot: (sql: string) => Promise<string>;
  cancelled: () => boolean;
};
export async function qualifyStatements(
  transport: FixedTransport,
  sink: (event: StatementEvent) => Promise<void>,
) {
  const { steps, planSha256 } = statementProgram();
  let session: FixedSession | undefined,
    completed = 0,
    expectedErrors = 0,
    snapshots = 0,
    journalPersisted = true,
    cleanupKnown = true;
  let result: "PASS" | "FAIL" | "INCONCLUSIVE" | "BLOCKED" = "INCONCLUSIVE";
  const emit = async (e: StatementEvent) => {
    try {
      await sink(e);
    } catch {
      journalPersisted = false;
      throw Error("STATEMENT_JOURNAL_WRITE_FAILED");
    }
  };
  const close = async () => {
    if (!session) return false;
    const owned = session;
    session = undefined;
    try {
      return await owned.close();
    } catch {
      return false;
    }
  };
  try {
    for (const step of steps) {
      if (transport.cancelled()) {
        result = "BLOCKED";
        break;
      }
      const base = {
        ordinal: step.spec.ordinal,
        statementSha256: step.spec.sha256,
      };
      await emit({
        ...base,
        phase: "intent",
        result: null,
        sqlState: null,
        observationSha256: null,
      });
      let observed: StatementEvent["result"] = "UNKNOWN",
        sqlState: string | null = null,
        observationSha256: string | null = null;
      try {
        if (step.spec.kind === "disconnect") {
          observed = (await close()) ? "OK" : "UNKNOWN";
          if (observed === "UNKNOWN") cleanupKnown = false;
        } else if (step.snapshot) {
          if (session) throw Error("UNEXPECTED_OPEN_SESSION");
          observationSha256 = observeTypedSnapshot(
            await transport.snapshot(step.sql!),
            step.snapshot,
          ).sha256;
          observed = "OK";
        } else {
          if (!session) session = await transport.open();
          const outcome = await session.execute(step.sql!);
          if (outcome.kind === "success")
            observed = step.spec.expected === "OK" ? "OK" : "FAIL";
          else if (outcome.kind === "sql-error") {
            sqlState = /^[0-9A-Z]{5}$/.test(outcome.sqlState)
              ? outcome.sqlState
              : null;
            observed =
              step.spec.expected === "EXPECTED_ERROR" && sqlState === "23502"
                ? "EXPECTED_ERROR"
                : "FAIL";
          }
        }
      } catch {
        observed = "UNKNOWN";
      }
      await emit({
        ...base,
        phase: "observed",
        result: observed,
        sqlState,
        observationSha256,
      });
      if (observed !== step.spec.expected) {
        result = observed === "FAIL" ? "FAIL" : "INCONCLUSIVE";
        break;
      }
      completed++;
      if (observed === "EXPECTED_ERROR") expectedErrors++;
      if (step.snapshot) snapshots++;
    }
    if (completed === steps.length && !transport.cancelled()) result = "PASS";
  } catch {
    result = "INCONCLUSIVE";
  } finally {
    if (session && !(await close())) cleanupKnown = false;
  }
  if (!cleanupKnown || !journalPersisted) result = "INCONCLUSIVE";
  return {
    kind: "fixed-statement-qualification" as const,
    planSha256,
    planned: steps.length,
    completed,
    expectedErrors,
    snapshots,
    journalPersisted,
    sessionClosed: cleanupKnown,
    result,
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    userMigrationsExecuted: false as const,
  };
}
