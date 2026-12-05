import { compileMongoFixturePlan } from "../../core/src/mongodb-plan.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { localPath } from "./local-path.js";

export async function inspectMongoFixturePlan(
  root: string,
  file: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENGINE_CONFIG_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, file, 16384);
  const plan = compileMongoFixturePlan(raw.value);
  const sourceSha256 = hash(raw.bytes);
  await guard.verify();
  if (
    hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
    sourceSha256
  )
    throw Error("MONGO_PLAN_CHANGED");
  await guard.verify();
  return {
    kind: "mongodb-fixture-plan-review" as const,
    engine: "mongodb" as const,
    version: plan.plan.version,
    sourceSha256,
    planSha256: hash(JSON.stringify(plan)),
    fixtureSha256: hash(JSON.stringify(plan.setup)),
    rows: plan.plan.rows,
    topology: plan.topology,
    phases: [
      { name: "setup", commands: plan.setup.length },
      { name: "up", commands: plan.up.length },
      { name: "down", commands: plan.down.length },
      { name: "forward", commands: plan.forward.length },
    ],
    checks: plan.afterChecks.map(({ id, expected }) => ({ id, expected })),
    transactionClaim: false,
    transactionProbeRequired: plan.transactionProbeRequired,
    execution: "NOT_RUN",
    verdict: "INCONCLUSIVE",
    executable: false,
  };
}
