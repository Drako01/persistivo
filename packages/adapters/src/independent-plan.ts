import { loadRuntimeConfig, hash } from "./runtime-preflight.js";
import {
  splitRecoveryBudget,
  archiveMaxBytes,
  independentPolicy,
} from "../../core/src/independent-recovery-contract.js";
import { independentProgram } from "./independent-backup-program.js";
import { fixtureProgram } from "./postgres-runtime-program.js";
export async function independentPlan(root: string, file: string) {
  const { config, configSha256 } = await loadRuntimeConfig(root, file),
    each = splitRecoveryBudget(config).budgets;
  const programSha256 = hash(
    JSON.stringify({ fixtureProgram, independentProgram }),
  );
  const plan = {
    kind: "independent-recovery-draft" as const,
    policy: independentPolicy,
    configSha256,
    programSha256,
    engine: config.engine.version,
    targets: 2,
    perTarget: {
      cpuMillis: each.cpuMillis,
      memoryMiB: each.memoryMiB,
      diskMiB: each.diskMiB,
    },
    archiveMaxBytes,
    runSeconds: config.budgets.runSeconds,
  };
  return {
    ...plan,
    planSha256: hash(JSON.stringify(plan)),
    verdict: "BLOCKED" as const,
    executable: false as const,
  };
}
