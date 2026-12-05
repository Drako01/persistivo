import { inspectSqlServerStatic } from "./sqlserver-static.js";

/** Conservative analysis of explicit, unnamed transaction boundaries across GO.
 * Neither COMMIT nor ROLLBACK implies actual execution, success or recoverability. */
export function reviewSqlServerTransactions(batches: ReturnType<typeof inspectSqlServerStatic>) {
  type Position = { batch: number; statement: number };
  type Group = { begin: Position; end: Position | null; statements: number; outcome: "declared-commit" | "declared-rollback" | "unknown" };
  const groups: Group[] = [];
  const findings: { code: string; at: Position }[] = [];
  let active: Group | null = null, uncertain = false, outside = 0;
  for (const [bi, batch] of batches.entries()) {
    for (const [si, statement] of batch.statements.entries()) {
      const at = { batch: bi + 1, statement: si + 1 };
      const event = statement.transaction;
      if (event === "begin") {
        if (active) {
          uncertain = true;
          findings.push({ code: "NESTED_TRANSACTION_UNSUPPORTED", at });
          active.statements++;
        } else {
          active = { begin: at, end: null, statements: 0, outcome: "unknown" };
        }
      } else if (event === "commit" || event === "rollback") {
        if (!active) {
          uncertain = true;
          findings.push({ code: "UNMATCHED_TRANSACTION_END", at });
        } else {
          active.end = at;
          active.outcome = uncertain ? "unknown" : event === "commit" ? "declared-commit" : "declared-rollback";
          groups.push(active);
          active = null;
        }
      } else {
        if (active) active.statements++;
        else outside++;
        if (event !== "none" || statement.kind === "unsupported" || statement.kind === "unknown") {
          uncertain = true;
          findings.push({ code: "TRANSACTION_SEMANTICS_UNKNOWN", at });
        }
      }
    }
  }
  if (active) {
    findings.push({ code: "UNCLOSED_TRANSACTION", at: active.begin });
    groups.push(active);
    uncertain = true;
  }
  // Once an unknown control-flow statement appears, subsequent lexical groups
  // cannot establish actual transaction state; do not claim safe boundaries.
  return { groups, findings, outside, coverage: uncertain ? "unknown" : "declared-boundaries",
    verdict: "INCONCLUSIVE", executable: false };
}
