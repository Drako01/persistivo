import { rootGuard } from "./runtime-journal-store.js";
import { inspectSelectedProject } from "./selected-project.js";
import { analyzeEngineProject } from "./engine-project.js";
import { inspectMongoFixturePlan } from "./m9-mongo-plan.js";
import { inspectSqlServerFixturePlan } from "./m9-sqlserver-plan.js";
import { inspectRelationalPlan } from "./relational-service.js";
import type { FindingTarget } from "./finding-targets.js";

export async function reviewSelectedProject(
  root: string,
  expectedSha256: string,
  onSources?: (targets: readonly (FindingTarget | null)[]) => void,
) {
  const guard = await rootGuard(root);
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
            report: await inspectSqlServerFixturePlan(root, selected.file, guard),
          }
        : selected.fixture
          ? {
              action: "relationalPlan" as const,
              report: await inspectRelationalPlan(root, selected.file, guard),
            }
          : {
              action: "engineProject" as const,
              report: await analyzeEngineProject(
                root,
                selected.file,
                undefined,
                (value) => { targets = value; },
                guard,
              ),
            };
  const observed = "configSha256" in review.report
    ? review.report.configSha256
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
