import { provisionOwnedTarget } from "./provision-owned-target.js";
import { abortableDockerCommand } from "./abortable-docker.js";
import {
  ownedDisposable,
  useOwned,
  type OwnedDisposable,
} from "./runtime-authority.js";
import type { RecordOwnership } from "./workspace-owned-recovery.js";
import {
  postgresCommerceProgram,
  runPostgresCommerce,
} from "./postgres-commerce-fixture.js";
import {
  executeWorkspaceRuntime,
  workspaceRuntimeReview,
  type WorkspaceRuntimeOptions,
} from "./workspace-runtime.js";
import { qualifyStatements } from "./statement-qualification.js";
import { statementProgram } from "./statement-program.js";
import type { StatementEvent } from "../../core/src/statement-journal.js";
import type { StatementBinding } from "./statement-binding.js";
import type { DockerStatementOpen } from "./docker-local.js";
import type {
  RuntimeCheckpoint,
  RuntimePhase,
  RuntimeResult,
} from "../../core/src/runtime-journal.js";
import { randomBytes } from "node:crypto";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import {
  runtimePolicyVersion,
  versionNumber,
  socketMount,
  type RuntimeConfig,
} from "../../core/src/runtime-contract.js";
import {
  inspectContainer,
  inspectLiveIsolation,
  inspectLiveBudgets,
  type OwnedTarget,
} from "../../core/src/docker-inspection.js";
import { DockerSqlError, type DockerCommand } from "./docker-local.js";
import {
  qualifyTypedFixture,
  typedReviewProgram,
  typedProgramSha256,
} from "./typed-migration-qualification.js";
import type {
  TypedCheckpoint,
  TypedJournalBinding,
} from "../../core/src/typed-execution-journal.js";
import {
  daemonObservation,
  imageObservation,
  hash,
} from "./runtime-preflight.js";
import { backupProgram } from "./postgres-backup-program.js";
import {
  createArguments,
  fixtureProgram,
  psqlArguments,
  startupCommand,
} from "./postgres-runtime-program.js";

export type Review = {
  phase: "provision" | "execute";
  digest: string;
  details: unknown;
  expiresAt: number;
};
export type Approve = (review: Review) => Promise<boolean>;
type Outcome = "NOT_RUN" | "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE";
export type RuntimeGuard = {
  current: () => Promise<boolean>;
  cancelled: () => boolean;
  ownershipCurrent?: () => Promise<void>;
};

export type StatementRuntimeOptions = {
  parentRunId: string;
  open: (
    binding: StatementBinding,
  ) => Promise<{ runId: string; append: (e: StatementEvent) => Promise<void> }>;
  session: DockerStatementOpen;
};
export async function qualifyRuntime(
  run: DockerCommand,
  config: RuntimeConfig,
  configSha256: string,
  approve: Approve,
  guard: RuntimeGuard,
  now = () => Date.now(),
  sink?: (checkpoint: RuntimeCheckpoint) => Promise<void>,
  typed?: {
    parentRunId: string;
    open: (binding: TypedJournalBinding) => Promise<{
      runId: string;
      append: (c: TypedCheckpoint) => Promise<void>;
    }>;
  },
  statement?: StatementRuntimeOptions,
  workspace?: WorkspaceRuntimeOptions,
  ownership?: RecordOwnership,
) {
  const receipt = workspace?.recordOwnership ?? ownership;
  sha256(configSha256);
  if (Number(!!typed) + Number(!!statement) + Number(!!workspace) > 1)
    throw Error("FIXTURE_MODE_CONFLICT");
  const commerceProgram = config.commerceFixture
    ? postgresCommerceProgram(config.commerceFixture)
    : null;
  let commerceEvidence: Awaited<ReturnType<typeof runPostgresCommerce>> | null =
    null;
  const workspaceReview = workspace
    ? workspaceRuntimeReview(workspace, config)
    : null;
  const statementPlan = statement ? statementProgram() : null;
  const statementReview = statementPlan
    ? {
        planSha256: statementPlan.planSha256,
        steps: statementPlan.steps.map((s) => ({ spec: s.spec, sql: s.sql })),
      }
    : null;
  const start = now(),
    deadline = start + config.budgets.runSeconds * 1000;
  const checks: { id: string; result: Outcome }[] = [];
  const journal: { phase: string; elapsedMs: number }[] = [];
  let authority: OwnedDisposable | undefined;
  let target: OwnedTarget | undefined,
    daemonId = "",
    attempted = false,
    cleanup: "NOT_REQUIRED" | "CLEANED" | "UNKNOWN" = "NOT_REQUIRED";
  let result: Outcome = "BLOCKED",
    planSha256 = "",
    executionSha256 = "",
    phase = "preflight";
  let journalPersisted = !!sink;
  let typedRunId: string | null = null,
    typedResult: Awaited<ReturnType<typeof qualifyTypedFixture>> | null = null;
  let workspaceResult: Awaited<
    ReturnType<typeof executeWorkspaceRuntime>
  > | null = null;
  let statementRunId: string | null = null,
    statementResult: Awaited<ReturnType<typeof qualifyStatements>> | null =
      null;
  const persist = async (next: RuntimePhase, terminal = false) => {
    if (!sink) return;
    try {
      await sink({
        phase: next,
        at: new Date(now()).toISOString(),
        configSha256,
        planSha256: planSha256 || null,
        executionSha256: executionSha256 || null,
        targetSha256: target ? hash(target.id) : null,
        result: terminal ? (result as RuntimeResult) : null,
        cleanup: terminal ? cleanup : null,
        ...(terminal && result !== "PASS" && guard.cancelled()
          ? { cancelled: true as const }
          : {}),
      });
    } catch {
      journalPersisted = false;
      throw new Error("RUNTIME_JOURNAL_WRITE_FAILED");
    }
  };
  const mark = async (next: RuntimePhase) => {
    phase = next;
    journal.push({ phase, elapsedMs: Math.max(0, now() - start) });
    await persist(next);
  };
  const remaining = () => Math.max(0, deadline - now());
  const call: DockerCommand = (args, timeout, input) => {
    const ms = Math.min(timeout, remaining());
    if (ms < 1 || guard.cancelled())
      throw new Error("RUN_CANCELLED_OR_EXPIRED");
    return abortableDockerCommand(run, args, ms, guard.cancelled, input);
  };
  const assertDaemon = async (command: DockerCommand) => {
    const d = await daemonObservation(command);
    if (!d.ready || d.id !== daemonId) throw new Error("DAEMON_CHANGED");
  };
  const assertConfig = async () => {
    await guard.ownershipCurrent?.();
    if (!(await guard.current())) throw new Error("CONFIG_CHANGED");
  };
  const inspect = async (command: DockerCommand) =>
    parseStrictJson(await command(["container", "inspect", target!.id], 10000));
  const verify = async (running: boolean) => {
    await assertConfig();
    await assertDaemon(call);
    const v = inspectContainer(
      await inspect(call),
      target!,
      config,
      startupCommand(config),
    );
    if (!v.ready || v.running !== running)
      throw new Error("TARGET_ISOLATION_BLOCKED");
  };
  const ownedCall: DockerCommand = async (args, timeout, input) => {
    if (
      !authority ||
      !target ||
      args[0] !== "container" ||
      args[1] !== "exec" ||
      args[args[2] === "-i" ? 3 : 2] !== target.id
    )
      throw Error("WORKSPACE_AUTHORITY_BLOCKED");
    return useOwned(authority, hash(target.id), () =>
      call(args, timeout, input),
    );
  };
  const review = async (phase: Review["phase"], details: unknown) => {
    const reviewed = structuredClone(details);
    const digest = hash(JSON.stringify(reviewed));
    if (phase === "provision") planSha256 = digest;
    else executionSha256 = digest;
    return (
      remaining() > 0 &&
      !guard.cancelled() &&
      (await guard.current()) &&
      (await approve({
        phase,
        digest,
        details: reviewed,
        expiresAt: deadline,
      })) &&
      hash(JSON.stringify(reviewed)) === digest &&
      remaining() > 0 &&
      !guard.cancelled() &&
      (await guard.current())
    );
  };
  try {
    await mark("preflight");
    await assertConfig();
    const daemon = await daemonObservation(call);
    if (!daemon.ready) throw new Error("DAEMON_UNQUALIFIED");
    daemonId = daemon.id;
    const image = await imageObservation(call, config);
    if (!image.ready) throw new Error("IMAGE_UNQUALIFIED");
    const nonce = hash(randomBytes(32)),
      args = createArguments(config, image.id, nonce);
    const plan = {
      policyVersion: runtimePolicyVersion,
      daemonSha256: hash(daemonId),
      configSha256,
      expiresAt: deadline,
      imageId: image.id,
      create: args,
      program: fixtureProgram,
      ...(commerceProgram ? { commerceProgram } : {}),
      backupProgram,
      ...(typed ? { typedProgram: typedReviewProgram() } : {}),
      ...(statementReview ? { statementProgram: statementReview } : {}),
      ...(workspaceReview ? { workspaceProgram: workspaceReview } : {}),
      cleanup: "inspect ownership then remove exact ID; no volume removal",
    };
    await mark("provision-approval");
    if (!(await review("provision", plan))) throw new Error("APPROVAL_DENIED");
    await assertConfig();
    await assertDaemon(call);
    const again = await imageObservation(call, config);
    if (!again.ready || again.id !== image.id) throw new Error("IMAGE_CHANGED");
    await mark("create");
    const created = await provisionOwnedTarget({
      imageId: image.id,
      nonce,
      intent: async () => {
        attempted = true;
        cleanup = "UNKNOWN";
        await receipt?.intent?.(
          "runtime",
          { imageId: image.id, nonce },
          hash(daemonId),
          planSha256,
        );
      },
      current: async () => {
        await assertConfig();
        await assertDaemon(call);
        const fresh = await imageObservation(call, config);
        if (!fresh.ready || fresh.id !== image.id) throw Error("IMAGE_CHANGED");
      },
      create: () => call(args, 30000),
      observed: (value) => {
        target = value;
      },
      verify: async () => {
        await mark("inspect-created");
        await verify(false);
      },
      receipt: async (value) => {
        await receipt?.("runtime", value, hash(daemonId), planSha256);
      },
    });
    target = created;
    const id = created.id;
    await mark("execution-approval");
    if (
      !(await review("execute", {
        planSha256,
        targetId: id,
        targetSha256: hash(id),
        expiresAt: deadline,
        command: startupCommand(config),
        program: fixtureProgram,
        ...(commerceProgram ? { commerceProgram } : {}),
        backupProgram,
        ...(typed ? { typedProgram: typedReviewProgram() } : {}),
        ...(statementReview ? { statementProgram: statementReview } : {}),
        ...(workspaceReview ? { workspaceProgram: workspaceReview } : {}),
      }))
    )
      throw new Error("APPROVAL_DENIED");
    await verify(false);
    await mark("start");
    await call(["container", "start", id], 30000);
    await mark("readiness");
    let ready = false;
    for (let i = 0; i < 20 && remaining() > 0; i++) {
      await verify(true);
      try {
        await call(
          [
            "container",
            "exec",
            id,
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
        setTimeout(resolve, Math.min(250, remaining())),
      );
    }
    if (!ready) throw new Error("POSTGRES_NOT_READY");
    await mark("live-isolation");
    await verify(true);
    const live = inspectLiveIsolation(
      await call(
        ["container", "exec", id, "cat", "/proc/self/mountinfo"],
        3000,
      ),
      await call(["container", "exec", id, "ls", "-1", "/sys/class/net"], 3000),
      await call(["container", "exec", id, "cat", "/proc/self/status"], 3000),
    );
    if (!live.ready) throw new Error("LIVE_ISOLATION_BLOCKED");
    checks.push({ id: "live-isolation", result: "PASS" });
    await mark("live-budgets");
    await verify(true);
    const budget = inspectLiveBudgets(
      await call(
        [
          "container",
          "exec",
          id,
          "cat",
          "/sys/fs/cgroup/cpu.max",
          "/sys/fs/cgroup/memory.max",
          "/sys/fs/cgroup/memory.swap.max",
          "/sys/fs/cgroup/pids.max",
        ],
        3000,
      ),
      config,
    );
    if (!budget.ready) throw new Error("LIVE_BUDGETS_BLOCKED");
    checks.push({ id: "live-budgets", result: "PASS" });
    await mark("server-profile");
    await verify(true);
    const profile = await call(
      psqlArguments(
        id,
        "SELECT current_setting('server_version_num'),current_setting('listen_addresses'),(SELECT setting FROM pg_settings WHERE name='statement_timeout'),(SELECT setting FROM pg_settings WHERE name='lock_timeout');",
      ),
      config.budgets.statementSeconds * 1000,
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
    checks.push({ id: "server-profile", result: "PASS" });
    authority = await ownedDisposable(hash(id), () => verify(true));
    for (const step of fixtureProgram) {
      await mark(step.id);
      await verify(true);
      const actual = await ownedCall(
        psqlArguments(id, step.sql),
        config.budgets.statementSeconds * 1000,
      );
      if (actual.trim() !== step.expected) {
        checks.push({ id: step.id, result: "FAIL" });
        result = "FAIL";
        throw new Error("FIXTURE_MISMATCH");
      }
      checks.push({ id: step.id, result: "PASS" });
    }
    if (config.commerceFixture)
      commerceEvidence = await runPostgresCommerce(
        config.commerceFixture,
        async (sql) => {
          await verify(true);
          return ownedCall(
            psqlArguments(id, sql),
            config.budgets.statementSeconds * 1000,
          );
        },
      );
    for (const step of backupProgram) {
      await mark(step.id);
      await verify(true);
      const actual = await ownedCall(
        ["container", "exec", id, ...step.argv],
        config.budgets.statementSeconds * 1000,
      );
      if (actual.trim() !== step.expected) {
        checks.push({ id: step.id, result: "FAIL" });
        result = "FAIL";
        throw new Error("BACKUP_FIXTURE_MISMATCH");
      }
      checks.push({ id: step.id, result: "PASS" });
    }
    if (typed) {
      if (!sink || !journalPersisted)
        throw new Error("PARENT_JOURNAL_REQUIRED");
      const child = await typed.open({
        programSha256: typedProgramSha256(),
        parentRunId: typed.parentRunId,
        configSha256,
        targetSha256: hash(id),
        executionSha256,
      });
      typedRunId = child.runId;
      const sql = async (statement: string) => {
        await verify(true);
        const argv = psqlArguments(id, statement);
        argv.splice(argv.length - 2, 0, "-v", "VERBOSITY=verbose");
        return (
          await ownedCall(argv, config.budgets.statementSeconds * 1000)
        ).trim();
      };
      typedResult = await qualifyTypedFixture(
        {
          query: sql,
          execute: async (statement) => {
            try {
              await sql(statement);
              return { kind: "success" };
            } catch (e) {
              return e instanceof DockerSqlError
                ? { kind: "sql-error", sqlState: e.sqlState }
                : { kind: "unknown" };
            }
          },
        },
        child.append,
      );
      if (typedResult.result !== "PASS" || !typedResult.journalPersisted)
        throw new Error("TYPED_QUALIFICATION_INCONCLUSIVE");
    }
    if (statement && statementPlan) {
      if (!sink || !journalPersisted) throw Error("PARENT_JOURNAL_REQUIRED");
      const child = await statement.open({
        parentRunId: statement.parentRunId,
        configSha256,
        targetSha256: hash(id),
        executionSha256,
        planSha256: statementPlan.planSha256,
      });
      statementRunId = child.runId;
      statementResult = await qualifyStatements(
        {
          cancelled: () => guard.cancelled() || remaining() < 1,
          open: async () => {
            await verify(true);
            if (!authority) throw Error("WORKSPACE_AUTHORITY_BLOCKED");
            const token = authority;
            const session = await useOwned(token, hash(id), () =>
              statement.session(id),
            );
            return {
              execute: async (sql) => {
                await verify(true);
                const timeout = Math.min(
                  remaining(),
                  config.budgets.statementSeconds * 1000,
                );
                if (timeout < 1 || guard.cancelled())
                  return { kind: "unknown" };
                return useOwned(token, hash(id), () =>
                  session.execute(sql, timeout),
                );
              },
              close: () => session.close(),
            };
          },
          snapshot: async (sql) => {
            await verify(true);
            return (
              await ownedCall(
                psqlArguments(id, sql),
                config.budgets.statementSeconds * 1000,
              )
            ).trim();
          },
        },
        child.append,
      );
      if (
        statementResult.result !== "PASS" ||
        !statementResult.journalPersisted ||
        !statementResult.sessionClosed
      )
        throw Error("STATEMENT_QUALIFICATION_INCONCLUSIVE");
    }
    if (workspace) {
      if (!sink || !journalPersisted) throw Error("PARENT_JOURNAL_REQUIRED");
      workspaceResult = await executeWorkspaceRuntime(workspace, {
        id,
        executionSha256,
        configSha256,
        config,
        run: ownedCall,
        verify: () => verify(true),
        remaining,
        cancelled: guard.cancelled,
      });
      if (workspaceResult.result !== "PASS") {
        if (workspaceResult.result === "FAIL") result = "FAIL";
        throw Error("WORKSPACE_QUALIFICATION_INCONCLUSIVE");
      }
    }
    result = "PASS";
    await mark("completed");
  } catch {
    if (result !== "FAIL") result = checks.length ? "INCONCLUSIVE" : "BLOCKED";
  } finally {
    // Cleanup is independently bounded and may only target the exact freshly created ID.
    if (target) {
      try {
        await persist("cleanup-start");
      } catch {
        /* verified cleanup still attempted */
      }
      const cleanupDeadline = now() + 20000;
      const clean: DockerCommand = async (args, timeout) => {
        await guard.ownershipCurrent?.();
        const ms = Math.min(timeout, cleanupDeadline - now());
        if (ms < 1) throw new Error("CLEANUP_EXPIRED");
        return run(args, ms);
      };
      try {
        await assertDaemon(clean);
        const inspected = await inspect(clean);
        if (
          !inspectContainer(inspected, target, config, startupCommand(config))
            .ready
        )
          throw new Error("CLEANUP_OWNERSHIP_UNVERIFIED");
        await clean(["container", "rm", "-f", target.id], 10000);
        await assertDaemon(clean);
        const left = await clean(
          [
            "container",
            "ls",
            "-aq",
            "--no-trunc",
            "--filter",
            "id=" + target.id,
          ],
          5000,
        );
        if (left.trim() === "") cleanup = "CLEANED";
      } catch {
        cleanup = "UNKNOWN";
      }
    }
  }
  if (
    result === "PASS" &&
    (guard.cancelled() || cleanup !== "CLEANED" || (sink && !journalPersisted))
  )
    result = "BLOCKED";
  try {
    await persist("terminal", true);
  } catch {
    if (result === "PASS") result = "BLOCKED";
  }
  return {
    kind: "postgres-runtime-qualification" as const,
    policyVersion: runtimePolicyVersion,
    configSha256,
    planSha256,
    executionSha256,
    phase,
    checks,
    journal,
    journalPersisted,
    result,
    cleanup,
    typedRunId,
    typedResult,
    statementRunId,
    statementResult,
    backupScope: "same-owned-container-distinct-database" as const,
    attempted,
    cancelled: guard.cancelled(),
    elapsedMs: Math.max(0, now() - start),
    verdict: "INCONCLUSIVE" as const,
    release: "INCONCLUSIVE" as const,
    userMigrationsExecuted:
      workspaceResult !== null && workspaceResult.execution.attempted > 0,
    ...(workspace ? { workspaceResult } : {}),
    ...(commerceProgram ? { commerceEvidence } : {}),
  };
}
