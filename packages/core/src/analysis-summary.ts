import type { Finding } from "./risk-rules.js";
import type { GrammarReport } from "./postgres-grammar.js";
export function summarizeAnalysis(
  migrations: readonly { grammar: GrammarReport; findings: Finding[] }[],
) {
  const severity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let unknownFiles = 0,
    statements = 0;
  for (const migration of migrations) {
    statements += migration.grammar.statements.length;
    if (migration.grammar.status !== "partial") unknownFiles++;
    for (const finding of migration.findings) severity[finding.severity]++;
  }
  return {
    severity,
    unknownFiles,
    statements,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
