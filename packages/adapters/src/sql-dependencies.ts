import { createHash } from "node:crypto";
import type { DependencyRef } from "../../core/src/relational-risk.js";
import type { DialectInspection } from "../../core/src/relational-lexical.js";
import type { GrammarReport } from "../../core/src/postgres-grammar.js";

export function collectSqlDependencies(
  refs: DependencyRef[],
  family: string,
  sql: string,
  ordinal: number,
  inspection: DialectInspection | GrammarReport,
) {
  for (const [i, statement] of inspection.statements.entries())
    for (const ref of statement.references ?? []) {
      // Do not assume case-folding, search path or quoted-name equivalence.
      const key = createHash("sha256")
        .update(
          JSON.stringify([
            family,
            ref.objectKind ?? "table",
            sql.slice(ref.span.start, ref.span.end),
          ]),
        )
        .digest("hex");
      refs.push({ key, role: ref.role, ordinal, statement: i + 1 });
      if (refs.length > 20000) throw Error("DEPENDENCY_LIMIT");
    }
}
