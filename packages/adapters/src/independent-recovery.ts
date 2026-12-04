import type { BackupTransferEvidence } from "../../core/src/m4-backup-fault.js";
import {
  checkBackupTransfer,
  observeBackupTransfer,
  checkRestoreTarget,
  corruptArchive,
  truncateArchive,
  injectIncompleteRestore,
  knownBackupFault,
} from "./m4-backup-fault.js";
import { postgresLockProbe } from "./m4-postgres-lock.js";
import { checkpointRunner, type CheckResult } from "./m4-checkpoint-runner.js";
import {
  captureWorkspaceRehearsal,
  comparableWorkspaceSnapshot,
} from "./workspace-rehearsal-snapshot.js";
import { observePostgresInvariants } from "./postgres-invariants.js";
import type { RelationalEvent } from "./relational-journal.js";
import { provisionOwnedTarget } from "./provision-owned-target.js";
import { abortableDockerCommand } from "./abortable-docker.js";
import {
  postgresCommerceProgram,
  runPostgresCommerce,
} from "./postgres-commerce-fixture.js";
import { type persistWorkspaceRehearsalSnapshot } from "./workspace-rehearsal-snapshot.js";
import {
  ownedDisposable,
  useOwned,
  type OwnedDisposable,
} from "./runtime-authority.js";
import type { RecordOwnership } from "./workspace-owned-recovery.js";
import {
  workspaceBackupProgram,
  independentWorkspaceReview,
  independentWorkspaceSnapshot,
} from "./workspace-independent-program.js";
import {
  workspaceReviewProgram,
  type WorkspacePlan,
} from "./workspace-runtime.js";
import {
  workspaceSetup,
  workspaceRoleExpected,
  workspaceRoleProbe,
  restrictedWorkspaceArgs,
  observeWorkspaceSnapshot,
  workspaceSnapshotQuery,
  emptyWorkspaceModel,
} from "./workspace-runtime-program.js";
import { runWorkspaceStatements } from "./workspace-runner.js";
import type { DockerWorkspaceOpen } from "./docker-local.js";
import type { WorkspaceEvent } from "../../core/src/workspace-journal.js";
import { randomBytes } from "node:crypto";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import {
  splitRecoveryBudget,
  independentPolicy,
  namespaces,
  distinctNamespaces,
  type IndependentPhase,
} from "../../core/src/independent-recovery-contract.js";
import {
  socketMount,
  versionNumber,
  type RuntimeConfig,
} from "../../core/src/runtime-contract.js";
import {
  inspectContainer,
  inspectLiveIsolation,
  inspectLiveBudgets,
  type OwnedTarget,
} from "../../core/src/docker-inspection.js";
import {
  daemonObservation,
  imageObservation,
  hash,
} from "./runtime-preflight.js";
import {
  createArguments,
  fixtureProgram,
  psqlArguments,
  startupCommand,
} from "./postgres-runtime-program.js";
import {
  independentProgram,
  validateArchive,
  verifyArchiveDigest,
  parseFixtureSnapshot,
} from "./independent-backup-program.js";
import type { DockerCommand } from "./docker-local.js";
import type { Approve, RuntimeGuard } from "./runtime-qualification.js";
import type {
  RecoverySide,
  RecoveryCleanup,
  RecoveryResult,
  IndependentCheckpoint,
} from "../../core/src/independent-journal.js";
type Snapshot = ReturnType<typeof parseFixtureSnapshot>;
export type IndependentWorkspace = {
  plan: WorkspacePlan;
  recordOwnership?: RecordOwnership;
  snapshot?: (
    binding: { runId: string; planSha256: string; targetSha256: string },
    point: "before" | "after",
    query: (sql: string) => Promise<string>,
  ) => ReturnType<typeof persistWorkspaceRehearsalSnapshot>;
  session: DockerWorkspaceOpen;
  lockWaiting?: (id: string) => void;
  checkpoint?: (
    binding: { runId: string; planSha256: string; targetSha256: string },
    event: RelationalEvent,
  ) => Promise<void>;
  restoreApproval?: (
    binding: {
      planSha256: string;
      executionSha256: string;
      baselineSha256: string;
      originSha256: string;
      destinationSha256: string;
    },
    expiresAt: number,
    active: () => Promise<void>,
  ) => Promise<string>;
  open: (binding: {
    planSha256: string;
    targetSha256: string;
    executionSha256: string;
    configSha256: string;
  }) => Promise<{
    runId: string;
    append: (e: WorkspaceEvent) => Promise<void>;
  }>;
};

export async function qualifyIndependentRecovery(
  run: DockerCommand,
  input: RuntimeConfig,
  configSha256: string,
  approve: Approve,
  guard: RuntimeGuard,
  sink: (c: IndependentCheckpoint) => Promise<void>,
  now = () => Date.now(),
  workspace?: IndependentWorkspace,
  ownership?: RecordOwnership,
) {
  const receipt = workspace?.recordOwnership ?? ownership;
  sha256(configSha256);
  if (workspace) {
    workspaceReviewProgram(workspace.plan, input);
    if (
      workspace.plan.manifest.stage !== "up" ||
      workspace.plan.baseline.schema.tables.length ||
      workspace.plan.baseline.data.length
    )
      throw Error("WORKSPACE_BACKUP_BASELINE_INVALID");
  }
  const commerceProgram = input.commerceFixture
    ? postgresCommerceProgram(input.commerceFixture)
    : null;
  let commerceEvidence: {
    origin: Awaited<ReturnType<typeof runPostgresCommerce>>;
    destination: Awaited<ReturnType<typeof runPostgresCommerce>>;
  } | null = null;
  const config = splitRecoveryBudget(input),
    deadline = now() + input.budgets.runSeconds * 1000;
  const authorities: Partial<Record<RecoverySide, OwnedDisposable>> = {};
  const targets: Partial<Record<RecoverySide, OwnedTarget>> = {},
    cleanup: Record<RecoverySide, RecoveryCleanup> = {
      origin: "NOT_REQUIRED",
      destination: "NOT_REQUIRED",
    };
  const checks: IndependentPhase[] = [];
  let phase: IndependentCheckpoint["phase"] = "preflight",
    daemonId = "",
    planSha256 = "",
    executionSha256 = "",
    result: RecoveryResult = "BLOCKED",
    journalPersisted = true;
  let workspaceRunId: string | null = null;
  const workspaceChecks: CheckResult[] = [];
  let ownedBefore: Awaited<
    ReturnType<typeof persistWorkspaceRehearsalSnapshot>
  > | null = null;
  let ownedAfter: Awaited<
    ReturnType<typeof persistWorkspaceRehearsalSnapshot>
  > | null = null;
  let workspaceExecution: Awaited<
    ReturnType<typeof runWorkspaceStatements>
  > | null = null;
  let restoreApprovalSha256: string | undefined;
  let backupTransfer: BackupTransferEvidence | undefined;
  let archive: ReturnType<typeof validateArchive> | null = null,
    originSnapshot: Snapshot | null = null,
    destinationSnapshot: Snapshot | null = null;
  const remaining = () => deadline - now();
  const call: DockerCommand = (args, timeout, input) => {
    const ms = Math.min(timeout, remaining());
    if (ms < 1 || guard.cancelled()) throw new Error("EXPIRED_OR_CANCELLED");
    return abortableDockerCommand(run, args, ms, guard.cancelled, input);
  };
  const current = async () => {
    await guard.ownershipCurrent?.();
    if (!(await guard.current())) throw new Error("CONFIG_CHANGED");
  };
  const assertDaemon = async (command: DockerCommand) => {
    const d = await daemonObservation(command);
    if (!d.ready || d.id !== daemonId) throw new Error("DAEMON_CHANGED");
  };
  const inspect = async (side: RecoverySide, command: DockerCommand) =>
    parseStrictJson(
      await command(["container", "inspect", targets[side]!.id], 10000),
    );
  const verify = async (side: RecoverySide, running: boolean) => {
    await current();
    await assertDaemon(call);
    const t = targets[side];
    if (!t) throw new Error("TARGET_MISSING");
    const v = inspectContainer(
      await inspect(side, call),
      t,
      config,
      startupCommand(config),
    );
    if (!v.ready || v.running !== running) throw new Error("TARGET_CHANGED");
  };
  const exec = async (
    side: RecoverySide,
    args: readonly string[],
    input?: string,
  ) => {
    await verify(side, true);
    const id = targets[side]!.id;
    return useTarget(side, () =>
      call(
        [
          "container",
          "exec",
          ...(input === undefined ? [] : ["-i"]),
          id,
          ...args,
        ],
        config.budgets.statementSeconds * 1000,
        input,
      ),
    );
  };
  const useTarget = <T>(side: RecoverySide, operation: () => Promise<T>) => {
    const token = authorities[side],
      target = targets[side];
    if (!token || !target) throw Error("WORKSPACE_AUTHORITY_BLOCKED");
    return useOwned(token, hash(target.id), operation);
  };
  const sql = async (side: RecoverySide, statement: string) => {
    await verify(side, true);
    return useTarget(side, () =>
      call(
        psqlArguments(targets[side]!.id, statement),
        config.budgets.statementSeconds * 1000,
      ),
    );
  };
  const restricted = async (side: RecoverySide, statement: string) => {
    await verify(side, true);
    return (
      await useTarget(side, () =>
        call(
          restrictedWorkspaceArgs(targets[side]!.id, statement),
          config.budgets.statementSeconds * 1000,
        ),
      )
    ).trim();
  };
  const mark = async (
    next: IndependentCheckpoint["phase"],
    terminal = false,
  ) => {
    phase = next;
    try {
      await sink({
        phase,
        at: new Date(now()).toISOString(),
        configSha256,
        planSha256: planSha256 || null,
        executionSha256: executionSha256 || null,
        originSha256: targets.origin ? hash(targets.origin.id) : null,
        destinationSha256: targets.destination
          ? hash(targets.destination.id)
          : null,
        archiveSha256: archive?.sha256 ?? null,
        ...(restoreApprovalSha256 ? { restoreApprovalSha256 } : {}),
        ...(backupTransfer ? { backupTransfer } : {}),
        originSnapshotSha256: originSnapshot?.sha256 ?? null,
        destinationSnapshotSha256: destinationSnapshot?.sha256 ?? null,
        result: terminal ? result : null,
        originCleanup: terminal ? cleanup.origin : null,
        destinationCleanup: terminal ? cleanup.destination : null,
        ...(terminal && result !== "PASS" && guard.cancelled()
          ? { cancelled: true as const }
          : {}),
      });
    } catch {
      journalPersisted = false;
      throw new Error("INDEPENDENT_JOURNAL_FAILED");
    }
  };
  const review = async (kind: "provision" | "execute", details: unknown) => {
    const reviewed = structuredClone(details);
    const digest = hash(JSON.stringify(reviewed));
    if (kind === "provision") planSha256 = digest;
    else executionSha256 = digest;
    if (
      remaining() < 1 ||
      guard.cancelled() ||
      !(await guard.current()) ||
      !(await approve({
        phase: kind,
        digest,
        details: reviewed,
        expiresAt: deadline,
      })) ||
      hash(JSON.stringify(reviewed)) !== digest ||
      !(await guard.current()) ||
      remaining() < 1 ||
      guard.cancelled()
    )
      throw new Error("APPROVAL_DENIED");
  };
  const start = async (side: RecoverySide) => {
    await verify(side, false);
    await call(["container", "start", targets[side]!.id], 30000);
    let ready = false;
    for (let i = 0; i < 20 && remaining() > 0; i++) {
      await verify(side, true);
      try {
        await call(
          [
            "container",
            "exec",
            targets[side]!.id,
            "pg_isready",
            "-q",
            "-h",
            socketMount,
            "-U",
            "postgres",
            "-d",
            "postgres",
          ],
          3000,
        );
        ready = true;
        break;
      } catch {}
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(250, Math.max(0, remaining()))),
      );
    }
    if (!ready) throw new Error("POSTGRES_NOT_READY");
    // The token is restricted to the freshly approved and verified container.
    // No fixture or migration runs until the live isolation checks pass.
    authorities[side] = await ownedDisposable(hash(targets[side]!.id), () =>
      verify(side, true),
    );
    const live = inspectLiveIsolation(
      await exec(side, ["cat", "/proc/self/mountinfo"]),
      await exec(side, ["ls", "-1", "/sys/class/net"]),
      await exec(side, ["cat", "/proc/self/status"]),
    );
    const budgets = inspectLiveBudgets(
      await exec(side, [
        "cat",
        "/sys/fs/cgroup/cpu.max",
        "/sys/fs/cgroup/memory.max",
        "/sys/fs/cgroup/memory.swap.max",
        "/sys/fs/cgroup/pids.max",
      ]),
      config,
    );
    if (!live.ready || !budgets.ready)
      throw new Error("LIVE_ISOLATION_BLOCKED");
    const profile = await sql(
      side,
      "SELECT current_setting('server_version_num'),current_setting('listen_addresses'),(SELECT setting FROM pg_settings WHERE name='statement_timeout'),(SELECT setting FROM pg_settings WHERE name='lock_timeout');",
    );
    if (
      profile.trim() !==
      [
        versionNumber(config),
        "",
        config.budgets.statementSeconds * 1000,
        config.budgets.lockSeconds * 1000,
      ].join("|")
    )
      throw new Error("SERVER_PROFILE_MISMATCH");
  };
  try {
    await mark("preflight");
    await current();
    const daemon = await daemonObservation(call);
    if (!daemon.ready) throw new Error("DAEMON_UNQUALIFIED");
    daemonId = daemon.id;
    const image = await imageObservation(call, config);
    if (!image.ready) throw new Error("IMAGE_UNQUALIFIED");
    const nonces = {
      origin: hash(randomBytes(32)),
      destination: hash(randomBytes(32)),
    };
    const args = {
      origin: createArguments(config, image.id, nonces.origin),
      destination: createArguments(config, image.id, nonces.destination),
    };
    const program = {
      ...(workspace
        ? { workspace: independentWorkspaceReview(workspace.plan) }
        : { fixtureProgram, independentProgram }),
      ...(commerceProgram ? { commerceProgram } : {}),
      archiveLimit: 384 * 1024,
      cleanup: "exact owned IDs only",
      budget: config.budgets,
    };
    await mark("provision-review");
    await review("provision", {
      policy: independentPolicy,
      configSha256,
      daemonSha256: hash(daemonId),
      expiresAt: deadline,
      args,
      program,
    });
    for (const side of ["origin", "destination"] as const) {
      await current();
      await assertDaemon(call);
      const again = await imageObservation(call, config);
      if (!again.ready || again.id !== image.id)
        throw new Error("IMAGE_CHANGED");
      await mark(side === "origin" ? "create-origin" : "create-destination");
      await provisionOwnedTarget({
        imageId: image.id,
        nonce: nonces[side],
        intent: async () => {
          cleanup[side] = "UNKNOWN";
          await receipt?.intent?.(
            side,
            { imageId: image.id, nonce: nonces[side] },
            hash(daemonId),
            planSha256,
          );
        },
        current: async () => {
          await current();
          await assertDaemon(call);
          const fresh = await imageObservation(call, config);
          if (!fresh.ready || fresh.id !== image.id)
            throw Error("IMAGE_CHANGED");
        },
        create: () => call(args[side], 30000),
        observed: (value) => {
          if (targets.origin?.id === value.id) throw Error("DUPLICATE_TARGET");
          targets[side] = value;
        },
        verify: () => verify(side, false),
        receipt: async (value) => {
          await receipt?.(side, value, hash(daemonId), planSha256);
        },
      });
    }
    await mark("execute-review");
    await review("execute", {
      planSha256,
      expiresAt: deadline,
      originId: targets.origin!.id,
      destinationId: targets.destination!.id,
      program,
    });
    await mark("start-origin");
    await start("origin");
    checks.push("start-origin");
    await mark("start-destination");
    await start("destination");
    checks.push("start-destination");
    await mark("namespace-isolation");
    const n = async (side: RecoverySide) => {
      const values = [];
      for (const k of namespaces)
        values.push(await exec(side, ["readlink", "/proc/self/ns/" + k]));
      return values;
    };
    if (!distinctNamespaces(await n("origin"), await n("destination")))
      throw new Error("SHARED_NAMESPACE");
    checks.push("namespace-isolation");
    await mark("fixture");
    if (input.commerceFixture) {
      const spec = input.commerceFixture;
      const origin = await runPostgresCommerce(spec, (q) => sql("origin", q));
      const destination = await runPostgresCommerce(spec, (q) =>
        sql("destination", q),
      );
      if (origin.dataSha256 !== destination.dataSha256)
        throw Error("COMMERCE_REPRODUCIBILITY");
      commerceEvidence = { origin, destination };
    }
    if (workspace) {
      for (const statement of workspaceSetup)
        if ((await sql("origin", statement)).trim() !== "")
          throw Error("WORKSPACE_SETUP_MISMATCH");
      const role = async () =>
        (await restricted("origin", workspaceRoleProbe)) ===
        workspaceRoleExpected;
      if (
        !(await role()) ||
        !observeWorkspaceSnapshot(
          await restricted("origin", workspaceSnapshotQuery),
          emptyWorkspaceModel,
        ).matched
      )
        throw Error("WORKSPACE_BACKUP_BASELINE_INVALID");
      const target = targets.origin!.id,
        child = await workspace.open({
          planSha256: workspace.plan.planSha256,
          targetSha256: hash(target),
          executionSha256,
          configSha256,
        });
      workspaceRunId = child.runId;
      const binding = {
        runId: child.runId,
        planSha256: workspace.plan.planSha256,
        targetSha256: hash(target),
      };
      const authority = await ownedDisposable(
        binding.targetSha256,
        async () => {
          await verify("origin", true);
          if (!(await role())) throw Error("WORKSPACE_ROLE_BLOCKED");
        },
      );
      const query = (q: string) =>
        useOwned(authority, binding.targetSha256, () =>
          restricted("origin", q),
        );
      if (workspace.snapshot) {
        ownedBefore = await workspace.snapshot(binding, "before", query);
        if (!ownedBefore.complete) {
          ownedAfter = await workspace
            .snapshot(binding, "after", async () => {
              throw Error("WORKSPACE_BASELINE_INCOMPLETE");
            })
            .catch(() => null);
          throw Error("WORKSPACE_SNAPSHOT_INCOMPLETE");
        }
      }
      const active = async () => {
        await verify("origin", true);
        if (!(await role()) || guard.cancelled() || remaining() < 1)
          throw Error("WORKSPACE_ROLE_BLOCKED");
      };
      const lockProbe = (check: Parameters<typeof postgresLockProbe>[0]) =>
        postgresLockProbe(check, {
          query,
          open: (allowed) =>
            useOwned(authority, binding.targetSha256, () =>
              workspace.session(target, allowed),
            ),
          active,
          remaining,
          cancelled: guard.cancelled,
          waiting: () => workspace.lockWaiting?.(check.id),
        });
      const runner = checkpointRunner({
        policy: workspace.plan.m4,
        stage: "up",
        targetSha256: binding.targetSha256,
        active,
        includeTiming: true,
        append: async (event) => {
          if (!workspace.checkpoint)
            throw Error("M4_PG_CHECKPOINT_SINK_MISSING");
          await workspace.checkpoint(binding, event);
        },
        metric: async (check) =>
          check.sql === "m4-compensation-baseline" &&
          workspace.plan.compensation
            ? comparableWorkspaceSnapshot(
                await captureWorkspaceRehearsal(binding, query),
                binding,
              ) === workspace.plan.compensation.snapshotSha256
              ? 0
              : 1
            : (await observePostgresInvariants([check], query, lockProbe))
                .observations[0]!.actual,
        snapshot: async () =>
          hash(JSON.stringify(await captureWorkspaceRehearsal(binding, query))),
        observations: workspaceChecks,
      });
      workspaceExecution = await runWorkspaceStatements(
        workspace.plan,
        {
          open: async (allowed) => {
            await verify("origin", true);
            if (!(await role())) throw Error("WORKSPACE_ROLE_BLOCKED");
            const session = await workspace.session(target, allowed);
            return {
              execute: (sql, ms, fault) =>
                useOwned(authority, binding.targetSha256, () =>
                  session.execute(sql, ms, fault),
                ),
              abort: () => session.abort?.(),
              close: () => session.close(),
              failureReason: () => session.failureReason?.(),
            };
          },
          current: async () => {
            await verify("origin", true);
            return await role();
          },
          remaining,
          cancelled: guard.cancelled,
          statementTimeoutMs: config.budgets.statementSeconds * 1000,
          ...(workspace.plan.m4 ? { boundary: runner.checkpoint } : {}),
        },
        child.append,
      );
      if (workspace.snapshot)
        ownedAfter = await workspace
          .snapshot(binding, "after", query)
          .catch(() => null);
      if (workspaceExecution.result !== "PASS") {
        if (workspaceExecution.result === "FAIL") result = "FAIL";
        throw Error("WORKSPACE_BACKUP_EXECUTION_FAILED");
      }
      if (workspace.plan.invariants) {
        try {
          await runner.finish(
            workspace.plan.invariants,
            workspace.plan.operations.length,
          );
        } catch (error) {
          if (
            error instanceof Error &&
            error.message === "M4_CHECKPOINT_FAILED"
          )
            result = "FAIL";
          throw error;
        }
      }
      if (workspace.snapshot && !ownedAfter?.complete)
        throw Error("WORKSPACE_SNAPSHOT_INCOMPLETE");
    } else
      for (const step of fixtureProgram) {
        if ((await sql("origin", step.sql)).trim() !== step.expected) {
          result = "FAIL";
          throw new Error("FIXTURE_MISMATCH");
        }
      }
    checks.push("fixture");
    await mark("origin-snapshot");
    originSnapshot = workspace
      ? await independentWorkspaceSnapshot(workspace.plan, (q) =>
          restricted("origin", q),
        )
      : parseFixtureSnapshot(await sql("origin", independentProgram.snapshot));
    checks.push("origin-snapshot");
    if (workspace?.plan.invariants) {
      if (!workspace.restoreApproval)
        throw Error("M4_PG_RESTORE_APPROVAL_SINK_MISSING");
      const active = async () => {
        await current();
        if (remaining() < 1 || guard.cancelled())
          throw Error("EXPIRED_OR_CANCELLED");
        await verify("origin", true);
        await verify("destination", true);
      };
      restoreApprovalSha256 = sha256(
        await workspace.restoreApproval(
          {
            planSha256,
            executionSha256,
            baselineSha256: originSnapshot.sha256,
            originSha256: hash(targets.origin!.id),
            destinationSha256: hash(targets.destination!.id),
          },
          deadline,
          active,
        ),
      );
      await active();
    }
    await mark("dump");
    if (
      (
        await exec(
          "origin",
          workspace ? workspaceBackupProgram.dump : independentProgram.dump,
        )
      ).trim() !== ""
    )
      throw new Error("DUMP_OUTPUT");
    checks.push("dump");
    await mark("read-archive");
    let encoded = await exec("origin", independentProgram.read);
    try {
      archive = validateArchive(encoded);
      const fault = workspace?.plan.m4?.backupFault;
      const bytes = Buffer.from(encoded.trim(), "base64");
      try {
        const transferred =
          fault?.kind === "archive-corruption"
            ? corruptArchive(bytes)
            : fault?.kind === "archive-truncation"
              ? truncateArchive(bytes)
              : bytes;
        const limit = fault?.kind === "storage-budget" ? 1 : 384 * 1024;
        if (workspace?.plan.invariants)
          backupTransfer = observeBackupTransfer(
            transferred,
            archive.sha256,
            limit,
            archive.bytes,
          );
        checkBackupTransfer(transferred, archive.sha256, limit, archive.bytes);
      } finally {
        bytes.fill(0);
      }
      if (fault)
        checkRestoreTarget(
          hash(targets.destination!.id),
          hash(targets.destination!.id),
          fault,
        );
      if (
        !verifyArchiveDigest(
          await exec("origin", independentProgram.digest),
          archive.sha256,
        )
      )
        throw new Error("SOURCE_ARCHIVE_CHANGED");
      checks.push("read-archive");
      await mark("write-archive");
      if (
        (
          await exec("destination", independentProgram.write, encoded)
        ).trim() !== ""
      )
        throw new Error("TRANSFER_OUTPUT");
      checks.push("write-archive");
    } finally {
      encoded = "";
    }
    await mark("verify-archive");
    if (
      !verifyArchiveDigest(
        await exec("destination", independentProgram.digest),
        archive.sha256,
      )
    ) {
      result = "FAIL";
      throw new Error("ARCHIVE_MISMATCH");
    }
    checks.push("verify-archive");
    await mark("restore-role");
    if (workspace) {
      for (const q of workspaceBackupProgram.role)
        if ((await sql("destination", q)).trim() !== "")
          throw Error("ROLE_OUTPUT");
    } else if (
      (await sql("destination", independentProgram.role)).trim() !== ""
    )
      throw new Error("ROLE_OUTPUT");
    checks.push("restore-role");
    await mark("restore");
    if (
      (
        await exec(
          "destination",
          workspace
            ? workspaceBackupProgram.restore
            : independentProgram.restore,
        )
      ).trim() !== ""
    )
      throw new Error("RESTORE_OUTPUT");
    checks.push("restore");
    await mark("destination-snapshot");
    try {
      if (workspace) {
        if (
          (await sql("destination", workspaceBackupProgram.revoke)).trim() !==
          ""
        )
          throw Error("ROLE_OUTPUT");
        await injectIncompleteRestore(
          workspace.plan.m4?.backupFault,
          "postgresql",
          (q) => restricted("destination", q),
          async () => {
            await verify("destination", true);
          },
        );
        destinationSnapshot = await independentWorkspaceSnapshot(
          workspace.plan,
          (q) => restricted("destination", q),
        );
      } else
        destinationSnapshot = parseFixtureSnapshot(
          await sql("destination", independentProgram.snapshot),
        );
    } catch {
      result = "FAIL";
      throw new Error("RESTORED_FIXTURE_MISMATCH");
    }
    checks.push("destination-snapshot");
    await mark("compare");
    if (
      originSnapshot.sha256 !== destinationSnapshot.sha256 ||
      workspace?.plan.m4?.backupFault
    ) {
      result = "FAIL";
      throw new Error("SNAPSHOT_MISMATCH");
    }
    checks.push("compare");
    await mark("completed");
    result = "PASS";
  } catch (error) {
    if (knownBackupFault(error)) result = "FAIL";
    if (result !== "FAIL") result = checks.length ? "INCONCLUSIVE" : "BLOCKED";
  } finally {
    if (targets.origin || targets.destination) {
      try {
        await mark("cleanup");
      } catch {}
      for (const side of ["destination", "origin"] as const) {
        const target = targets[side];
        if (!target) continue;
        const end = now() + 20000;
        const clean: DockerCommand = async (args, timeout) => {
          await guard.ownershipCurrent?.();
          const ms = Math.min(timeout, end - now());
          if (ms < 1) throw new Error("CLEANUP_EXPIRED");
          return run(args, ms);
        };
        try {
          await assertDaemon(clean);
          const d = await inspect(side, clean);
          if (
            !inspectContainer(d, target, config, startupCommand(config)).ready
          )
            throw Error("OWNERSHIP_CHANGED");
          await clean(["container", "rm", "-f", target.id], 10000);
          await assertDaemon(clean);
          if (
            (
              await clean(
                [
                  "container",
                  "ls",
                  "-aq",
                  "--no-trunc",
                  "--filter",
                  "id=" + target.id,
                ],
                5000,
              )
            ).trim() === ""
          )
            cleanup[side] = "CLEANED";
        } catch {
          cleanup[side] = "UNKNOWN";
        }
      }
    }
  }
  if (
    result === "PASS" &&
    (guard.cancelled() ||
      !journalPersisted ||
      cleanup.origin !== "CLEANED" ||
      cleanup.destination !== "CLEANED")
  )
    result = "BLOCKED";
  try {
    await mark("terminal", true);
  } catch {
    if (result === "PASS") result = "BLOCKED";
  }
  return {
    kind: "independent-recovery-qualification" as const,
    policy: independentPolicy,
    configSha256,
    planSha256,
    executionSha256,
    result,
    cleanup,
    checks,
    journalPersisted,
    archive,
    ...(restoreApprovalSha256 ? { restoreApprovalSha256 } : {}),
    ...(backupTransfer ? { backupTransfer } : {}),
    originSnapshot,
    destinationSnapshot,
    ...(commerceProgram ? { commerceEvidence } : {}),
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    userMigrationsExecuted:
      workspaceExecution !== null && workspaceExecution.attempted > 0,
    ...(workspace
      ? {
          workspaceRunId,
          workspaceExecution,
          ...(workspace.plan.invariants || workspace.plan.m4
            ? { workspaceChecks }
            : {}),
          ownedBefore,
          ownedAfter,
          workspacePlanSha256: workspace.plan.planSha256,
        }
      : {}),
  };
}
