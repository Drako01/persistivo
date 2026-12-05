import {
  inspectSqlServerStatic,
  type SqlServerReference,
} from "../../core/src/sqlserver-static.js";
import { reviewSqlServerTransactions } from "../../core/src/sqlserver-transaction-review.js";
import type { DependencyRef } from "../../core/src/relational-risk.js";
import { hash } from "./runtime-preflight.js";

const roles: Record<SqlServerReference["operation"], DependencyRef["role"]> = {
  create: "defines",
  alter: "mutates",
  drop: "drops",
  write: "mutates",
  read: "reads",
  "foreign-key": "reads",
  index: "mutates",
};

/** Adapt restricted T-SQL observations to the existing framework workbench.
 * Raw table identities never leave this function; nothing is executable. */
export function inspectSqlServerFrameworkPhase(sql: string, ordinal: number) {
  const captured: SqlServerReference[] = [];
  const batches = inspectSqlServerStatic(sql, (reference) => {
    if (captured.length >= 20000) throw Error("DEPENDENCY_LIMIT");
    captured.push(reference);
  });
  const offsets: number[] = [];
  let count = 0;
  for (const batch of batches) {
    offsets.push(count);
    count += batch.statements.length;
  }
  const statements = batches.flatMap((batch) => batch.statements);
  const transactions = reviewSqlServerTransactions(batches);
  const refs: DependencyRef[] = [];
  for (const reference of captured) {
    if (!reference.identity) continue;
    refs.push({
      key: hash(JSON.stringify(["sqlserver", reference.identity])),
      role: roles[reference.operation],
      ordinal,
      statement: offsets[reference.batch - 1]! + reference.statement,
    });
  }
  const unknown =
    !statements.length ||
    transactions.coverage === "unknown" ||
    captured.some((reference) => reference.identity === null) ||
    statements.some(
      (statement) =>
        statement.semantic === "unsupported" ||
        (statement.semantic === "lexical-only" &&
          !(
            statement.kind === "transaction-control" &&
            [
              "begin",
              "commit",
              "rollback",
              "savepoint",
              "rollback-savepoint",
            ].includes(statement.transaction)
          )),
    );
  const findings = statements.map((statement) => ({
    id:
      statement.risk === "potentially-destructive"
        ? "TSQL_DESTRUCTIVE_REVIEW"
        : statement.risk === "schema-change"
          ? "TSQL_SCHEMA_REVIEW"
          : statement.risk === "data-change"
            ? "TSQL_DATA_REVIEW"
            : statement.risk === "read-only-review"
              ? "TSQL_READ_REVIEW"
              : statement.kind === "transaction-control" &&
                  [
                    "begin",
                    "commit",
                    "rollback",
                    "savepoint",
                    "rollback-savepoint",
                  ].includes(statement.transaction)
                ? "TSQL_TRANSACTION_REVIEW"
                : "TSQL_SEMANTICS_UNKNOWN",
    severity:
      statement.risk === "potentially-destructive"
        ? "high"
        : statement.risk === "schema-change" || statement.risk === "data-change"
          ? "medium"
          : statement.risk === "read-only-review"
            ? "info"
            : statement.kind === "transaction-control" &&
                [
                  "begin",
                  "commit",
                  "rollback",
                  "savepoint",
                  "rollback-savepoint",
                ].includes(statement.transaction)
              ? "info"
              : "unknown",
    line: statement.line,
    column: statement.column,
  }));
  return {
    status: unknown ? ("unknown" as const) : ("partial" as const),
    statements,
    findings,
    refs,
    transactions,
    executable: false as const,
  };
}
