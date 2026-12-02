import { qualificationProgram } from "./typed-migration-qualification.js";
import { planTypedMigration } from "../../core/src/typed-migration-plan.js";
import {
  initialFixtureState,
  type FixtureState,
} from "../../core/src/typed-migration-state.js";
import {
  typedSetupStatements,
  typedOperationSql,
  snapshotSql,
} from "./typed-migration-sql.js";
import {
  parseStatementPlan,
  type StatementSpec,
} from "../../core/src/statement-journal.js";
import { hash } from "./runtime-preflight.js";
type Step = {
  spec: StatementSpec;
  sql: string | null;
  snapshot: FixtureState | null;
};
export function statementProgram() {
  const steps: Step[] = [];
  const add = (
    group: number,
    kind: StatementSpec["kind"],
    sql: string | null,
    expected: StatementSpec["expected"] = "OK",
    snapshot: FixtureState | null = null,
  ) => {
    steps.push({
      spec: {
        ordinal: steps.length + 1,
        group,
        kind,
        sha256: hash(sql ?? "fixed-session-disconnect"),
        expected,
      },
      sql,
      snapshot,
    });
  };
  for (const sql of typedSetupStatements) add(0, "setup", sql);
  add(0, "disconnect", null);
  add(
    0,
    "snapshot",
    snapshotSql(initialFixtureState()),
    "OK",
    initialFixtureState(),
  );
  const plan = planTypedMigration(qualificationProgram());
  if (plan.blocked) throw Error("STATEMENT_PROGRAM_BLOCKED");
  for (const g of plan.groups) {
    add(g.ordinal, "begin", "BEGIN");
    add(g.ordinal, "role", "SET LOCAL ROLE persistivo_typed_role");
    for (const [i, op] of g.operations.entries())
      add(
        g.ordinal,
        "operation",
        typedOperationSql(op),
        g.failureAt === i + 1 ? "EXPECTED_ERROR" : "OK",
      );
    if (g.expected === "success")
      add(g.ordinal, g.mode, g.mode === "commit" ? "COMMIT" : "ROLLBACK");
    add(g.ordinal, "disconnect", null);
    add(g.ordinal, "snapshot", snapshotSql(g.after), "OK", g.after);
  }
  const specs = parseStatementPlan(steps.map((s) => s.spec));
  return { steps, specs, planSha256: hash(JSON.stringify(specs)) };
}
