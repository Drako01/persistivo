import {
  resolveEngine,
  type EngineFamily,
} from "../../core/src/engine-registry.js";
import {
  resolveRelationalAdapter,
  type RelationalOperationalAdapter,
} from "./relational-operational-adapter.js";
import {
  executeOwnedWorkspace,
  executeIndependentWorkspace,
} from "./workspace-execution-service.js";
import { capturePostgresSource } from "./postgres-source.js";
import {
  workspacePlanSummary,
  workspaceRecoverySummary,
} from "./workspace-plan.js";
import { recoverOwnedWorkspace } from "./workspace-owned-recovery.js";
import {
  reviewBoundWorkspace,
  reviewIndependentWorkspace,
  reviewRecoveryWorkspace,
} from "./workspace-runtime-store.js";
import { readRuntimeEvidence } from "./runtime-evidence-store.js";
import { recoverRelationalOwnership } from "./relational-ownership.js";
import { readRelationalEvidence } from "./relational-evidence.js";

type PostgresExecution = Parameters<typeof executeOwnedWorkspace>[0];
type PostgresSource = Parameters<typeof capturePostgresSource>[0];
type PostgresRecovery = Parameters<typeof recoverOwnedWorkspace>[0];
type RelationalExecution = Parameters<
  RelationalOperationalAdapter["rehearse"]
>[0];
type RelationalSource = Parameters<RelationalOperationalAdapter["capture"]>[0];
type RelationalRecovery = Parameters<typeof recoverRelationalOwnership>[0];
const postgres = Object.freeze({
  family: "postgresql" as const,
  describe: (version: string) => resolveEngine("postgresql").describe(version),
  plan: workspacePlanSummary,
  recoveryPlan: workspaceRecoverySummary,
  rehearse: (request: PostgresExecution, independent = false) =>
    independent
      ? executeIndependentWorkspace(request)
      : executeOwnedWorkspace(request),
  capture: (request: PostgresSource) => capturePostgresSource(request),
  recovery: (request: PostgresRecovery) => recoverOwnedWorkspace(request),
  evidence: readRuntimeEvidence,
  reviewBound: reviewBoundWorkspace,
  reviewIndependent: reviewIndependentWorkspace,
  reviewRecovery: reviewRecoveryWorkspace,
});
function relational(family: Exclude<EngineFamily, "postgresql">) {
  const adapter = resolveRelationalAdapter(family);
  return Object.freeze({
    family,
    describe: adapter.describe,
    rehearse: (request: RelationalExecution) => adapter.rehearse(request),
    capture: (request: RelationalSource) => adapter.capture(request),
    recovery: (request: RelationalRecovery) =>
      recoverRelationalOwnership(request),
    evidence: readRelationalEvidence,
  });
}
const adapters = {
  postgresql: postgres,
  mysql: relational("mysql"),
  mariadb: relational("mariadb"),
  sqlite: relational("sqlite"),
};
export function resolveOperationalEngine(family: "postgresql"): typeof postgres;
export function resolveOperationalEngine(
  family: Exclude<EngineFamily, "postgresql">,
): ReturnType<typeof relational>;
export function resolveOperationalEngine(
  family: EngineFamily,
): typeof postgres | ReturnType<typeof relational>;
export function resolveOperationalEngine(family: EngineFamily) {
  if (!Object.hasOwn(adapters, family)) throw Error("UNSUPPORTED_ENGINE");
  return adapters[family];
}
