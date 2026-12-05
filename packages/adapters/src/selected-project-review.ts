import { workspacePlanSummary } from "./workspace-plan.js";
import { rootGuard } from "./runtime-journal-store.js";
import { inspectSelectedProject } from "./selected-project.js";
import { analyzeEngineProject } from "./engine-project.js";
import { inspectMongoFixturePlan } from "./m9-mongo-plan.js";
import { inspectSqlServerFixturePlan } from "./m9-sqlserver-plan.js";
import { inspectRelationalPlan } from "./relational-service.js";
import type { FindingTarget } from "./finding-targets.js";
import { localPath } from "./local-path.js";

export async function reviewSelectedProject(
  root: string,
  expectedSha256: string,
  onSources?: (targets: readonly (FindingTarget | null)[]) => void,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENGINE_CONFIG_ROOT_MISMATCH");
  await guard.verify();
  const selected = await inspectSelectedProject(root, guard);
  if (selected.status !== "configured" || selected.sha256 !== expectedSha256)
    throw Error("ENGINE_CONFIG_CHANGED");
  let targets: readonly (FindingTarget | null)[] = [];
  const review =
    selected.engine === "mongodb"
      ? {
          action: "mongoFixturePlan" as const,
          report: await inspectMongoFixturePlan(root, selected.file, guard),
        }
      : selected.engine === "sqlserver"
        ? {
            action: "sqlServerFixturePlan" as const,
            report: await inspectSqlServerFixturePlan(
              root,
              selected.file,
              guard,
            ),
          }
        : selected.fixture
          ? {
              action: "relationalPlan" as const,
              report: await inspectRelationalPlan(root, selected.file, guard),
            }
          : selected.workspacePlan
            ? {
                action: "workspacePlan" as const,
                report: await workspacePlanSummary(root, selected.file, guard),
              }
            : {
                action: "engineProject" as const,
                report: await analyzeEngineProject(
                  root,
                  selected.file,
                  undefined,
                  (value) => {
                    targets = value;
                  },
                  guard,
                ),
              };
  const observed =
    "configSha256" in review.report
      ? review.report.configSha256
      : "projectSha256" in review.report
        ? review.report.projectSha256
        : review.report.sourceSha256;
  const latest = await inspectSelectedProject(root, guard);
  if (
    observed !== expectedSha256 ||
    latest.status !== "configured" ||
    latest.sha256 !== expectedSha256 ||
    latest.file !== selected.file
  )
    throw Error("ENGINE_CONFIG_CHANGED");
  await guard.verify();
  onSources?.(targets);
  return {
    ...review,
    engine: selected.engine,
    version: selected.version,
    configSha256: expectedSha256,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
