import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { planTypedMigration } from "../../core/src/typed-migration-plan.js";
import { compileTypedGroup } from "./typed-migration-sql.js";
export async function typedMigrationAnalysis(root: string, file: string) {
  const raw = await readLocalJson(root, file, 16384),
    plan = planTypedMigration(raw.value);
  const groups = plan.groups.map((g) => ({
    ...g,
    statementSha256:
      g.outcome === "BLOCKED" ? null : hash(compileTypedGroup(g)),
  }));
  const report = { ...plan, groups, inputSha256: hash(raw.bytes) };
  return { ...report, planSha256: hash(JSON.stringify(report)) };
}
export async function typedMigrationSummary(root: string, file: string) {
  const r = await typedMigrationAnalysis(root, file);
  return {
    inputSha256: r.inputSha256,
    planSha256: r.planSha256,
    groups: r.groups.length,
    requestedGroups: r.requestedGroups,
    commits: r.groups.filter((g) => g.outcome === "PLANNED_COMMIT").length,
    rollbacks: r.groups.filter((g) => g.outcome === "PLANNED_ROLLBACK").length,
    expectedFailures: r.groups.filter(
      (g) => g.outcome === "PLANNED_CONSTRAINT_FAILURE",
    ).length,
    blocked: r.blocked,
    rows: r.metrics.rows,
    verdict: r.verdict,
    executable: false as const,
  };
}
