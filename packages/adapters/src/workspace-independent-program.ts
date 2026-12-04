import { observePostgresInvariants } from "./postgres-invariants.js";
import { socketMount } from "../../core/src/runtime-contract.js";
import {
  workspaceRole,
  workspaceSchema,
  workspaceDataQuery,
} from "../../core/src/workspace-sql.js";
import {
  workspaceSetup,
  workspaceRoleProbe,
  workspaceRoleExpected,
  workspaceSnapshotQuery,
  observeWorkspaceSnapshot,
} from "./workspace-runtime-program.js";
import { observeWorkspaceData } from "./workspace-data-evidence.js";
import { hash } from "./runtime-preflight.js";
import type { WorkspacePlan } from "./workspace-runtime.js";
import { independentProgram } from "./independent-backup-program.js";
const archive = "/tmp/persistivo-independent.dump";
export const workspaceBackupProgram = {
  dump: [
    "pg_dump",
    "-h",
    socketMount,
    "-U",
    workspaceRole,
    "-w",
    "-d",
    "postgres",
    "--schema=" + workspaceSchema,
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    "--file",
    archive,
  ],
  read: independentProgram.read,
  write: independentProgram.write,
  digest: independentProgram.digest,
  role: [
    ...workspaceSetup.filter((s) => !s.startsWith("CREATE SCHEMA")),
    "GRANT CREATE ON DATABASE postgres TO persistivo_workspace",
  ],
  restore: [
    "pg_restore",
    "-h",
    socketMount,
    "-U",
    "postgres",
    "-w",
    "--dbname",
    "postgres",
    "--exit-on-error",
    "--single-transaction",
    "--no-owner",
    "--no-privileges",
    "--role=" + workspaceRole,
    archive,
  ],
  revoke: "REVOKE CREATE ON DATABASE postgres FROM persistivo_workspace",
  roleProbe: workspaceRoleProbe,
  snapshot: workspaceSnapshotQuery,
};
export function independentWorkspaceReview(plan: WorkspacePlan) {
  return {
    planSha256: plan.planSha256,
    manifest: plan.manifest,
    statements: plan.steps.map((s) => s.sql),
    setup: workspaceSetup,
    backup: workspaceBackupProgram,
    dataQueries: plan.data.map(workspaceDataQuery),
    ...(plan.invariants ? { invariants: plan.invariants } : {}),
  };
}
export async function independentWorkspaceSnapshot(
  plan: WorkspacePlan,
  query: (sql: string) => Promise<string>,
) {
  if ((await query(workspaceRoleProbe)) !== workspaceRoleExpected)
    throw Error("WORKSPACE_BACKUP_ROLE_BLOCKED");
  const schema = observeWorkspaceSnapshot(
      await query(workspaceSnapshotQuery),
      plan.model,
    ),
    data = await observeWorkspaceData(plan.data, query);
  if (!schema.matched || !data.matched)
    throw Error("WORKSPACE_BACKUP_SNAPSHOT_MISMATCH");
  const invariants = plan.invariants
    ? await observePostgresInvariants(
        plan.invariants.filter((check) => !check.lockProbe),
        query,
      )
    : null;
  if (invariants && invariants.result !== "PASS")
    throw Error(
      invariants.result === "FAIL"
        ? "WORKSPACE_BACKUP_INVARIANT_MISMATCH"
        : "WORKSPACE_BACKUP_INVARIANT_UNKNOWN",
    );
  return {
    sha256: hash(
      JSON.stringify({
        schema: schema.sha256,
        data: data.observations,
        ...(invariants ? { invariants } : {}),
      }),
    ),
    rows: data.observations.reduce((n, x) => n + x.observedRows, 0),
    columns: plan.model.tables.reduce((n, t) => n + t.columns.length, 0),
    constraints: plan.model.tables.reduce(
      (n, t) => n + t.columns.filter((c) => c.primary || c.unique).length,
      0,
    ),
  };
}
