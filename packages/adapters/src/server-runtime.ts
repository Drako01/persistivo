import {
  executionFaultAt,
  type M4ExecutionFaultMode,
} from "../../core/src/m4-policy.js";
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
import { boundServerInvariant } from "./m4-bound-query.js";
import {
  verifyM4Dependencies,
  verifyCompensationBaseline,
} from "./m4-dependencies.js";
import { approveIndependentRestore } from "./m4-restore-approval.js";
import { provisionOwnedTarget } from "./provision-owned-target.js";
import { recordRelationalPlan } from "./relational-plan-evidence.js";
import {
  ownedDisposable,
  useOwned,
  type OwnedDisposable,
} from "./runtime-authority.js";
import {
  recordRehearsalSnapshot,
  snapshotDigest,
} from "./rehearsal-snapshot.js";
import {
  OperationError,
  type OperationFailure,
} from "../../core/src/operation-failure.js";
import { withOwnedRun, verifyOwnedRun } from "./owned-run.js";
import { ownedApproval } from "./owned-approval.js";
import { progressCounter, type RuntimeObserver } from "./operation-progress.js";
import {
  recordRelationalOwnership,
  recordRelationalProvision,
  recordRelationalServerIntent,
} from "./relational-ownership.js";
import { createHash, randomBytes } from "node:crypto";
import { serverCheckMetric } from "./integrity-projection.js";
import { checkpointRunner } from "./m4-checkpoint-runner.js";
import { checkpointsAt } from "../../core/src/m4-policy.js";
import {
  compileRelationalPlan,
  type CompiledCheck,
  type CompiledStatement,
} from "../../core/src/relational-plan.js";
import {
  serverPolicy,
  inspectServerImage,
  serverCreateArgs,
  verifyServerTarget,
  serverClientArgs,
  verifyServerProfile,
  verifyServerLive,
  verifyServerSessionPolicy,
} from "../../core/src/server-runtime-policy.js";
import { type OwnedTarget } from "../../core/src/docker-inspection.js";
import {
  withLocalDocker,
  DockerSqlError,
  type DockerCommand,
} from "./docker-local.js";
import { daemonObservation } from "./runtime-preflight.js";
import { ownedServerSnapshot } from "./server-catalog.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import {
  createRelationalJournal,
  relationalSourceRef,
  type RelationalSourceRef,
  type RelationalEvent,
} from "./relational-journal.js";
import type { Approve } from "./runtime-qualification.js";
const hash = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const digest = (v: unknown) => hash(JSON.stringify(v));
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
type Stage = "setup" | "up" | "down" | "forward";
type Result = "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE";
const session =
  "SET SESSION sql_mode='STRICT_ALL_TABLES,NO_BACKSLASH_ESCAPES,NO_ENGINE_SUBSTITUTION'; SET SESSION foreign_key_checks=1; SET SESSION autocommit=1; ";
const provision =
  "CREATE DATABASE persistivo_fixture CHARACTER SET utf8mb4 COLLATE utf8mb4_bin; CREATE USER 'persistivo_runner'@'localhost'; GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON persistivo_fixture.* TO 'persistivo_runner'@'localhost';";
async function rehearseServerInternal(
  root: string,
  file: string,
  imageDigest: string,
  approve: Approve,
  signal?: AbortSignal,
  expectedSourceSha256?: string,
  observer?: RuntimeObserver,
) {
  const source = await readLocalJson(root, file, 262144),
    plan = compileRelationalPlan(source.value),
    p = serverPolicy(plan, imageDigest),
    guard = await rootGuard(root);
  const sourceSha256 = hash(source.bytes);
  if (
    expectedSourceSha256 !== undefined &&
    sourceSha256 !== expectedSourceSha256
  )
    throw Error("SERVER_PLAN_CHANGED");
  await verifyM4Dependencies(guard.selected, plan, sourceSha256);
  const planSha256 = digest({ sourceSha256, plan, image: p.image }),
    journal = await createRelationalJournal(
      guard.selected,
      p.family,
      planSha256,
    );
  const deadline = Date.now() + 180000;
  let result: Result = "BLOCKED",
    cleanup: "NOT_REQUIRED" | "CLEANED" | "UNKNOWN" = "NOT_REQUIRED",
    targetSha256: string | null = null,
    executionSha256: string | null = null,
    persisted = true,
    backupVerified = false,
    backupSha256: string | null = null;
  const targets: OwnedTarget[] = [];
  let createUncertain = false;
  let cleanupStarted = false;
  const stages: {
    stage: Stage;
    result: Result;
    acknowledged: number;
    implicitCommits: number;
    snapshot: Awaited<ReturnType<typeof ownedServerSnapshot>> | null;
    rollbackVerified: boolean;
    groupRollbacks: number;
    partialEffects: boolean;
    elapsedMs: number;
    lockSamples: number[];
    checks: {
      id: string;
      expected: number;
      actual: number | null;
      result: "PASS" | "FAIL" | "INCONCLUSIVE";
    }[];
  }[] = [];
  const notify = progressCounter(observer);
  const append = async (e: RelationalEvent) => {
    try {
      await journal.append(e);
      notify(e.stage + ":" + e.phase + (e.check ? ":" + e.check.id : ""));
    } catch (err) {
      persisted = false;
      throw err;
    }
  };
  const active = async () => {
    if (signal?.aborted || Date.now() >= deadline)
      throw Error("SERVER_INTERRUPTED");
    await guard.verify();
    await verifyOwnedRun(guard.selected);
    if (
      hash((await readLocalJson(guard.selected, file, 262144)).bytes) !==
      sourceSha256
    )
      throw Error("SERVER_PLAN_CHANGED");
    if (signal?.aborted || Date.now() >= deadline)
      throw Error("SERVER_INTERRUPTED");
  };
  const review = ownedApproval(journal.runId, deadline, approve, active);
  const planArtifactSha256 = await recordRelationalPlan(
    guard.selected,
    { runId: journal.runId, planSha256, sourceSha256 },
    plan,
    p.image,
  );
  await append({
    stage: "provision",
    phase: "start",
    planArtifactSha256,
    targetSha256: null,
    statementSha256: null,
    result: null,
  });
  try {
    await withLocalDocker(async (run, _fixed, _workspace, openServer) => {
      const daemon = await daemonObservation(run);
      if (!daemon.ready) throw Error("SERVER_DAEMON_BLOCKED");
      const call: DockerCommand = async (args, timeout, input) => {
        await active();
        return run(
          args,
          Math.max(1, Math.min(timeout, deadline - Date.now())),
          input,
          signal,
        );
      };
      const inspect = async (t: OwnedTarget) =>
        JSON.parse(
          await call(["container", "inspect", t.id], 10000),
        ) as unknown;
      const verify = async (t: OwnedTarget, running = true) => {
        const current = await daemonObservation(call);
        if (!current.ready || current.id !== daemon.id)
          throw Error("SERVER_DAEMON_CHANGED");
        if (verifyServerTarget(await inspect(t), t, p) !== running)
          throw Error("SERVER_TARGET_STATE");
      };
      const authority = new Map<string, OwnedDisposable>();
      const sql = async (
        t: OwnedTarget,
        statement: string,
        role: "root" | "persistivo_runner" = "persistivo_runner",
        database = true,
      ) => {
        const token = authority.get(t.id);
        if (!token) throw Error("SERVER_AUTHORITY_BLOCKED");
        return useOwned(token, digest(t), () =>
          call(
            serverClientArgs(p, t.id, role, database, session + statement),
            15000,
          ),
        );
      };
      const verifyRole = async (t: OwnedTarget) => {
        if (
          (await sql(t, "SELECT CURRENT_USER();")).trim() !==
          "persistivo_runner@localhost"
        )
          throw Error("SERVER_ROLE_MISMATCH");
        verifyServerSessionPolicy(
          await sql(
            t,
            "SELECT @@session.sql_mode,@@session.foreign_key_checks,@@session.innodb_lock_wait_timeout,@@session.lock_wait_timeout,@@session.autocommit;",
          ),
        );
        const grants = (await sql(t, "SHOW GRANTS FOR CURRENT_USER();"))
          .trim()
          .split("\n");
        if (
          grants.length !== 2 ||
          !grants.some((g) => /^GRANT USAGE ON \*\.\* TO /.test(g)) ||
          !grants.some((g) => {
            const match =
              /^GRANT ([A-Z ,]+) ON [`]?persistivo_fixture[`]?\.\* TO [`\']?persistivo_runner[`\']?@[`\']?localhost[`\']?$/.exec(
                g,
              );
            return (
              !!match &&
              match[1]!.split(", ").sort().join(",") ===
                "ALTER,CREATE,DELETE,DROP,INDEX,INSERT,REFERENCES,SELECT,UPDATE"
            );
          })
        )
          throw Error("SERVER_ROLE_GRANTS");
      };
      try {
        const imageId = inspectServerImage(
          JSON.parse(await call(["image", "inspect", p.image], 10000)),
          p,
        );
        const nonces = [
          randomBytes(16).toString("hex"),
          randomBytes(16).toString("hex"),
        ];
        const commands = nonces.map((n) => serverCreateArgs(p, imageId, n));
        await review("provision", {
          planSha256,
          sourceSha256,
          projectSha256: hash(guard.selected),
          ...(plan.fixture ? { fixtureSha256: digest(plan.fixture) } : {}),
          limits: {
            seconds: 180,
            diskBytes: 536870912,
            memoryBytes: 805306368,
            maxStatements: 128,
            maxRows: 1024,
          },
          image: p.image,
          imageId,
          daemon: daemon.id,
          commands,
          plan,
          scope: "owned-synthetic-only",
          deadline,
        });
        for (let i = 0; i < 2; i++) {
          const freshDaemon = await daemonObservation(call);
          const freshImage = inspectServerImage(
            JSON.parse(await call(["image", "inspect", p.image], 10000)),
            p,
          );
          if (!freshDaemon.ready || freshDaemon.id !== daemon.id)
            throw Error("SERVER_DAEMON_CHANGED");
          if (freshImage !== imageId) throw Error("SERVER_IMAGE_UNVERIFIED");
          const provision = {
            stage: "provision" as const,
            targetSha256: null,
            statementSha256: digest(commands[i]!),
          };
          await append({
            ...provision,
            phase: "provision-intent",
            result: null,
          });
          cleanup = "UNKNOWN";
          createUncertain = true;
          try {
            await provisionOwnedTarget({
              imageId,
              nonce: nonces[i]!,
              intent: async () => {
                await recordRelationalServerIntent(
                  guard.selected,
                  journal.runId,
                  sourceSha256,
                  planSha256,
                  {
                    kind: "server",
                    daemonSha256: hash(daemon.id),
                    imageDigest,
                    targets,
                    pending: { imageId, nonce: nonces[i]! },
                  },
                );
              },
              current: async () => {
                await active();
                const d = await daemonObservation(call);
                const img = inspectServerImage(
                  JSON.parse(await call(["image", "inspect", p.image], 10000)),
                  p,
                );
                if (!d.ready || d.id !== daemon.id || img !== imageId)
                  throw Error("SERVER_PROVISION_CHANGED");
              },
              create: () => call(commands[i]!, 15000),
              observed: (t) => {
                if (targets.some((known) => known.id === t.id))
                  throw Error("DUPLICATE_TARGET");
                targets.push(t);
                createUncertain = false;
              },
              verify: (t) => verify(t, false),
              receipt: async () => {
                await recordRelationalProvision(
                  guard.selected,
                  journal.runId,
                  sourceSha256,
                  planSha256,
                  {
                    kind: "server",
                    daemonSha256: hash(daemon.id),
                    imageDigest,
                    targets,
                  },
                );
              },
            });
          } catch (error) {
            await append({
              ...provision,
              phase: "provision-result",
              result: "UNKNOWN",
            });
            throw error;
          }
          await append({
            ...provision,
            phase: "provision-result",
            result: "OK",
          });
        }
        const preparedTargetSha256 = digest(targets);
        await recordRelationalOwnership(
          guard.selected,
          journal.runId,
          sourceSha256,
          planSha256,
          preparedTargetSha256,
          {
            kind: "server",
            daemonSha256: hash(daemon.id),
            imageDigest,
            targets,
          },
        );
        await append({
          stage: "provision",
          phase: "target",
          targetSha256: preparedTargetSha256,
          statementSha256: null,
          result: null,
        });
        targetSha256 = preparedTargetSha256;
        executionSha256 = await review("execute", {
          planSha256,
          sourceSha256,
          projectSha256: hash(guard.selected),
          targetSha256,
          targets,
          plan,
          cleanup: "exact-owned-containers-only",
          deadline,
        });
        for (const t of targets) {
          await verify(t, false);
          await call(["container", "start", t.id], 10000);
          authority.set(
            t.id,
            await ownedDisposable(digest(t), () => verify(t)),
          );
          let ready = false;
          for (let attempt = 0; attempt < 40 && !ready; attempt++) {
            await active();
            await verify(t);
            try {
              const v = await sql(
                t,
                "SELECT VERSION(),@@skip_networking,@@local_infile,@@default_storage_engine,@@character_set_server,@@collation_server;",
                "root",
                false,
              );
              verifyServerProfile(v, p);
              ready = true;
            } catch {
              await sleep(500);
            }
          }
          if (!ready) throw Error("SERVER_NOT_READY");
          const interfaces = (
            await call(
              ["container", "exec", t.id, "ls", "-1", "/sys/class/net"],
              5000,
            )
          ).trim();
          const status = await call(
            ["container", "exec", t.id, "cat", "/proc/self/status"],
            5000,
          );
          const mountInfo = await call(
            ["container", "exec", t.id, "cat", "/proc/self/mountinfo"],
            5000,
          );
          const cgroup = await call(
            [
              "container",
              "exec",
              t.id,
              "cat",
              "/sys/fs/cgroup/cpu.max",
              "/sys/fs/cgroup/memory.max",
              "/sys/fs/cgroup/memory.swap.max",
              "/sys/fs/cgroup/pids.max",
            ],
            5000,
          );
          verifyServerLive(mountInfo, cgroup);
          if (
            interfaces !== "lo" ||
            !/^Uid:\s+999\s+999\s+999\s+999$/m.test(status) ||
            !/^NoNewPrivs:\s+1$/m.test(status) ||
            !/^Seccomp:\s+2$/m.test(status) ||
            !["CapEff", "CapPrm", "CapBnd", "CapAmb"].every((k) =>
              new RegExp("^" + k + ":\\s+0+$", "m").test(status),
            )
          )
            throw Error("SERVER_LIVE_ISOLATION");
          await sql(t, provision, "root", false);
          await verifyRole(t);
        }
        const origin = targets[0]!,
          destination = targets[1]!;
        const query = (s: string) => sql(origin, s);
        const capture = async (q = query) => {
          const s = await ownedServerSnapshot(q, p.family, {
            version: plan.version,
            identity: targetSha256!,
          });
          if (!s.catalog) throw Error("SERVER_SNAPSHOT_CATALOG");
          return { ...s, catalog: s.catalog };
        };
        const snapshotBinding = {
          runId: journal.runId,
          planSha256,
          targetSha256: targetSha256!,
        };
        const execute = async (
          stage: Stage,
          statement: string,
          operation: () => Promise<void>,
          sourceRef?: RelationalSourceRef,
        ) => {
          const statementSha256 = hash(statement),
            base = {
              stage,
              targetSha256,
              statementSha256,
              ...(sourceRef ? { sourceRef } : {}),
            };
          await active();
          await verifyRole(origin);
          await append({ ...base, phase: "intent", result: null });
          let outcome: "OK" | "FAIL" | "UNKNOWN" = "UNKNOWN";
          let failure: OperationFailure | undefined,
            sqlState: string | undefined;
          try {
            await active();
            await operation();
            outcome = "OK";
          } catch (e) {
            if (e instanceof DockerSqlError) {
              outcome = "FAIL";
              failure = "SQL";
              if (/^[0-9A-Z]{5}$/.test(e.sqlState)) sqlState = e.sqlState;
            } else
              failure = signal?.aborted
                ? "CANCELLED"
                : Date.now() >= deadline
                  ? "TIMEOUT"
                  : e instanceof OperationError
                    ? e.failure
                    : "UNKNOWN";
          }
          await append({
            ...base,
            phase: "observed",
            result: outcome,
            ...(failure ? { failure } : {}),
            ...(sqlState ? { sqlState } : {}),
          });
          if (outcome !== "OK")
            throw Error(
              outcome === "FAIL"
                ? "SERVER_STATEMENT_FAILED"
                : "SERVER_STATEMENT_UNCERTAIN",
            );
        };
        const stage = async (
          name: Stage,
          steps: CompiledStatement[],
          checks: CompiledCheck[],
          expected?: Awaited<ReturnType<typeof capture>>,
        ) => {
          const began = performance.now(),
            prior = await capture();
          await recordRehearsalSnapshot(
            guard.selected,
            snapshotBinding,
            name,
            "snapshot-before",
            prior,
            append,
          );
          let acknowledged = 0,
            implicitCommits = 0,
            groupRollbacks = 0,
            snapshot: Awaited<ReturnType<typeof capture>> | null = null,
            stageResult: Result = "INCONCLUSIVE",
            rollbackVerified = false,
            partialEffects = false;
          const lockSamples: number[] = [],
            observations: {
              id: string;
              expected: number;
              actual: number | null;
              result: "PASS" | "FAIL" | "INCONCLUSIVE";
            }[] = [];
          const sample = async () => {
            try {
              // Fixed read-only probe with PROCESS privilege inside the verified owned target only.
              const raw = (
                await sql(
                  origin,
                  "SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE TRX_STATE='LOCK WAIT'",
                  "root",
                  false,
                )
              ).trim();
              if (/^\d+$/.test(raw) && lockSamples.length < 32)
                lockSamples.push(Number(raw));
            } catch {}
          };
          const trace = (index: number) =>
            relationalSourceRef(
              sourceSha256,
              name,
              index,
              name === "setup" && plan.fixture
                ? plan.fixture.materializedRows + 3
                : 0,
            );
          const preamble = session
            .trim()
            .split("; ")
            .map((v) => v.replace(/;$/, ""));
          try {
            const { checkpoint, finish } = checkpointRunner({
              policy: plan.m4,
              stage: name,
              targetSha256: targetSha256!,
              active,
              append,
              observations,
              metric: async (check) => {
                if (!check.lockProbe)
                  return serverCheckMetric(
                    check,
                    await query(boundServerInvariant(check)),
                  );
                if (
                  serverCheckMetric(
                    check,
                    await query(boundServerInvariant(check)),
                  ) !== 1
                )
                  return null;
                const token = authority.get(origin.id);
                if (!token) return null;
                const lock = check.lockProbe.sql,
                  hold = check.lockProbe.holdSql;
                const handle = await useOwned(token, digest(origin), () =>
                  openServer(p, origin.id, [
                    ...preamble,
                    "START TRANSACTION",
                    hold,
                    "ROLLBACK",
                  ]),
                );
                const abort = () => handle.abort?.();
                signal?.addEventListener("abort", abort, { once: true });
                let actual: number | null = null;
                try {
                  for (const statement of [
                    ...preamble,
                    "START TRANSACTION",
                    hold,
                  ]) {
                    await active();
                    const response = await handle.execute(
                      statement,
                      Math.min(5000, deadline - Date.now()),
                    );
                    if (response.kind !== "success") return null;
                  }
                  try {
                    notify("lock:waiting:" + check.id);
                    await query(
                      "SET SESSION innodb_lock_wait_timeout=1; " + lock,
                    );
                    actual = 0;
                  } catch (error) {
                    if (
                      error instanceof DockerSqlError &&
                      error.engineCode === "1205"
                    )
                      actual = 1;
                  }
                  const rolled = await handle.execute(
                    "ROLLBACK",
                    Math.min(5000, deadline - Date.now()),
                  );
                  if (rolled.kind !== "success") actual = null;
                } finally {
                  signal?.removeEventListener("abort", abort);
                  if (!(await handle.close().catch(() => false))) actual = null;
                }
                await active();
                return actual;
              },
              snapshot: async () => digest(snapshotDigest(await capture())),
            });
            await checkpoint(0);
            for (let i = 0; i < steps.length; ) {
              await sample();
              const step = steps[i]!;
              if (step.durability === "implicit-commit") {
                await execute(
                  name,
                  step.sql,
                  async () => {
                    await query(step.sql);
                  },
                  trace(i),
                );
                acknowledged++;
                implicitCommits++;
                i++;
                await checkpoint(i);
                continue;
              }
              const groupStart = i;
              const group: CompiledStatement[] = [];
              while (
                i < steps.length &&
                steps[i]!.durability === "transactional" &&
                (i === groupStart ||
                  checkpointsAt(plan.m4, name, i).length === 0)
              )
                group.push(steps[i++]!);
              const groupBefore = await capture();
              await verify(origin);
              const transaction = [
                "START TRANSACTION",
                "SAVEPOINT persistivo_group",
                "RELEASE SAVEPOINT persistivo_group",
                "COMMIT",
              ];
              const token = authority.get(origin.id);
              if (!token) throw Error("SERVER_AUTHORITY_BLOCKED");
              const handle = await useOwned(token, digest(origin), () =>
                openServer(p, origin.id, [
                  ...preamble,
                  ...transaction,
                  ...group.map((x) => x.sql),
                ]),
              );
              let closed = false,
                committed = false;
              const runStatement = async (
                statement: string,
                fault?: M4ExecutionFaultMode,
              ) => {
                await verify(origin);
                await active();
                const abort = () => handle.abort?.();
                signal?.addEventListener("abort", abort, { once: true });
                if (signal?.aborted) abort();
                try {
                  const r = await useOwned(token, digest(origin), () =>
                    handle.execute(
                      statement,
                      Math.max(1, Math.min(15000, deadline - Date.now())),
                      fault,
                    ),
                  );
                  if (r.kind === "sql-error")
                    throw new DockerSqlError(r.sqlState);
                  if (r.kind !== "success")
                    throw new OperationError(
                      handle.failureReason?.() ?? "UNKNOWN",
                    );
                } finally {
                  signal?.removeEventListener("abort", abort);
                }
              };
              try {
                for (const setup of preamble) await runStatement(setup);
                await execute(name, transaction[0]!, () =>
                  runStatement(transaction[0]!),
                );
                await execute(name, transaction[1]!, () =>
                  runStatement(transaction[1]!),
                );
                for (const [offset, item] of group.entries()) {
                  await execute(
                    name,
                    item.sql,
                    () =>
                      runStatement(
                        item.sql,
                        executionFaultAt(
                          plan.m4,
                          name,
                          groupStart + offset + 1,
                        ),
                      ),
                    trace(groupStart + offset),
                  );
                  acknowledged++;
                }
                await execute(name, transaction[2]!, () =>
                  runStatement(transaction[2]!),
                );
                await execute(name, transaction[3]!, () =>
                  runStatement(transaction[3]!),
                );
                committed = true;
              } finally {
                closed = await handle.close().catch(() => false);
                if (!committed && closed) {
                  try {
                    const after = await capture();
                    if (snapshotDigest(after) === snapshotDigest(groupBefore))
                      groupRollbacks++;
                  } catch {}
                }
              }
              if (!closed || !committed)
                throw Error("SERVER_SESSION_UNCERTAIN");
              await checkpoint(i);
            }
            if (name === "setup")
              for (const probe of plan.rejectionProbes ?? []) {
                await verifyRole(origin);
                const before = await capture();
                const base = {
                  stage: name,
                  targetSha256,
                  statementSha256: hash(probe.sql),
                  expectedRejection: probe.expectedCode,
                  ...(probe.engineCode
                    ? { expectedEngineCode: probe.engineCode }
                    : {}),
                };
                await active();
                await append({ ...base, phase: "intent", result: null });
                let code: string | undefined, engineCode: string | undefined;
                let result: "OK" | "FAIL" | "UNKNOWN" = "UNKNOWN";
                try {
                  await active();
                  try {
                    await query(probe.sql);
                    result = "FAIL";
                  } catch (error) {
                    if (error instanceof DockerSqlError) {
                      code = error.sqlState;
                      engineCode = error.engineCode;
                      result = "FAIL";
                    } else throw error;
                  }
                  if (
                    code === probe.expectedCode &&
                    engineCode === probe.engineCode &&
                    snapshotDigest(await capture()) === snapshotDigest(before)
                  )
                    result = "OK";
                } catch {}
                await append({
                  ...base,
                  phase: "observed",
                  result,
                  ...(result === "OK"
                    ? {
                        observedRejection: code!,
                        ...(engineCode
                          ? { observedEngineCode: engineCode }
                          : {}),
                      }
                    : {
                        failure:
                          result === "FAIL"
                            ? ("SQL" as const)
                            : ("UNKNOWN" as const),
                      }),
                });
                if (result !== "OK") throw Error("SERVER_STATEMENT_UNCERTAIN");
              }
            if (plan.m4) await finish(checks, steps.length);
            else
              for (const check of checks) {
                const actual = serverCheckMetric(
                  check,
                  await query(boundServerInvariant(check)),
                );
                const outcome =
                  actual === null
                    ? "INCONCLUSIVE"
                    : actual === check.expected
                      ? "PASS"
                      : "FAIL";
                observations.push({
                  id: check.id,
                  expected: check.expected,
                  actual,
                  result: outcome,
                });
              }
            snapshot = await capture();
            stageResult =
              observations.some((c) => c.result === "FAIL") ||
              (expected &&
                snapshotDigest(expected) !== snapshotDigest(snapshot))
                ? "FAIL"
                : observations.some((c) => c.result === "INCONCLUSIVE") ||
                    lockSamples.length === 0
                  ? "INCONCLUSIVE"
                  : "PASS";
            partialEffects =
              stageResult !== "PASS" &&
              snapshotDigest(snapshot) !== snapshotDigest(prior);
          } catch (e) {
            if (
              ["SERVER_STATEMENT_FAILED", "M4_CHECKPOINT_FAILED"].includes(
                (e as Error).message,
              )
            )
              stageResult = "FAIL";
            try {
              snapshot = await capture();
              partialEffects =
                snapshotDigest(snapshot) !== snapshotDigest(prior);
              rollbackVerified =
                groupRollbacks > 0 && !partialEffects && implicitCommits === 0;
            } catch {
              // Missing observations cannot prove an unsuccessful statement had no effect.
              partialEffects = true;
            }
          } finally {
            try {
              await recordRehearsalSnapshot(
                guard.selected,
                snapshotBinding,
                name,
                "snapshot-after",
                snapshot,
                append,
              );
            } catch {
              stageResult = "INCONCLUSIVE";
            }
            stages.push({
              stage: name,
              result: stageResult,
              acknowledged,
              implicitCommits,
              snapshot,
              rollbackVerified,
              groupRollbacks,
              partialEffects,
              elapsedMs: Math.max(0, Math.round(performance.now() - began)),
              lockSamples,
              checks: observations,
            });
          }
          if (stageResult !== "PASS") {
            result = stageResult;
            throw Error("SERVER_STAGE_STOPPED");
          }
          return snapshot!;
        };
        const baseline = await stage("setup", plan.setup, plan.beforeChecks);
        await verifyM4Dependencies(guard.selected, plan, sourceSha256);
        verifyCompensationBaseline(plan, baseline);
        const up = await stage("up", plan.up, plan.afterChecks);
        if (plan.down.length) {
          await stage("down", plan.down, plan.beforeChecks, baseline);
          await stage("forward", plan.forward, plan.afterChecks, up);
        }
        const recoveryBinding = plan.m4
          ? {
              recoveryApprovalSha256: await approveIndependentRestore(
                guard.selected,
                {
                  runId: journal.runId,
                  planSha256,
                  sourceSha256,
                  targetSha256: targetSha256!,
                  parentExecutionSha256: executionSha256!,
                  baselineSha256: snapshotDigest(up),
                  originSha256: hash(origin.id),
                  destinationSha256: hash(destination.id),
                },
                approve,
                active,
                deadline,
              ),
            }
          : {};
        const statementSha256 = hash(
            "owned-server-independent-logical-restore-v1",
          ),
          base = {
            stage: "backup" as const,
            targetSha256,
            statementSha256,
            ...recoveryBinding,
          };
        let backupTransfer: BackupTransferEvidence | undefined;
        await append({ ...base, phase: "intent", result: null });
        try {
          await verify(origin);
          await verify(destination);
          const dump = await call(
            [
              "container",
              "exec",
              origin.id,
              p.dump,
              "--no-defaults",
              "--protocol=socket",
              "--socket=/run/mysqld/mysqld.sock",
              "--user=root",
              "--single-transaction",
              "--skip-lock-tables",
              "--skip-comments",
              ...(p.family === "mysql"
                ? ["--no-tablespaces", "--set-gtid-purged=OFF"]
                : []),
              "persistivo_fixture",
            ],
            30000,
          );
          if (!dump || Buffer.byteLength(dump) > 524288)
            throw Error("SERVER_BACKUP_LIMIT");
          backupSha256 = hash(dump);
          const fault = plan.m4?.backupFault;
          const bytes = Buffer.from(dump);
          const transferred =
            fault?.kind === "archive-corruption"
              ? corruptArchive(bytes)
              : fault?.kind === "archive-truncation"
                ? truncateArchive(bytes)
                : bytes;
          const limit = fault?.kind === "storage-budget" ? 1 : 524288;
          if (plan.m4)
            backupTransfer = observeBackupTransfer(
              transferred,
              backupSha256,
              limit,
              bytes.length,
            );
          checkBackupTransfer(transferred, backupSha256, limit, bytes.length);
          await verify(destination);
          checkRestoreTarget(hash(destination.id), hash(destination.id), fault);
          if (snapshotDigest(await capture()) !== snapshotDigest(up))
            throw Error("M4_BACKUP_SOURCE_CHANGED");
          const empty = await sql(
            destination,
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()",
          );
          if (empty.trim() !== "0") throw Error("M4_RESTORE_TARGET_NOT_EMPTY");
          await call(
            serverClientArgs(p, destination.id, "root", true),
            30000,
            dump,
          );
          await verifyRole(destination);
          await injectIncompleteRestore(
            fault,
            p.family,
            (q) => sql(destination, q),
            async () => {
              await active();
              await verify(destination);
            },
          );
          const restored = await capture((s) => sql(destination, s));
          backupVerified = snapshotDigest(restored) === snapshotDigest(up);
          for (const check of plan.afterChecks) {
            const actual = serverCheckMetric(
              check,
              await sql(destination, boundServerInvariant(check)),
            );
            if (actual === null)
              throw Error("SERVER_RESTORE_INVARIANT_UNKNOWN");
            if (actual !== check.expected) backupVerified = false;
          }
          if (fault && backupVerified) {
            backupVerified = false;
            throw Error("M4_FAULT_NOT_OBSERVED");
          }
          await append({
            ...base,
            phase: "observed",
            ...(backupTransfer ? { backupTransfer } : {}),
            result: backupVerified ? "OK" : "FAIL",
          });
          result = backupVerified ? "PASS" : "FAIL";
        } catch (error) {
          result = knownBackupFault(error) ? "FAIL" : "INCONCLUSIVE";
          try {
            await append({
              ...base,
              phase: "observed",
              ...(backupTransfer ? { backupTransfer } : {}),
              result: result === "FAIL" ? "FAIL" : "UNKNOWN",
            });
          } catch {}
        }
      } finally {
        // Cleanup is independent of cancellation and never acts on imported journal identifiers.
        cleanupStarted = true;
        try {
          await append({
            stage: "cleanup",
            phase: "cleanup-start",
            targetSha256,
            statementSha256: null,
            result: null,
          });
        } catch {}
        let clean = targets.length > 0 && !createUncertain;
        for (const t of targets) {
          try {
            await verifyOwnedRun(guard.selected);
            const cleanupDaemon = await daemonObservation(run);
            if (!cleanupDaemon.ready || cleanupDaemon.id !== daemon.id)
              throw Error("SERVER_CLEANUP_OWNERSHIP");
            // The validator throws on changed isolation; both running and stopped are eligible.
            verifyServerTarget(
              JSON.parse(await run(["container", "inspect", t.id], 10000)),
              t,
              p,
            );
            await run(["container", "rm", "-f", t.id], 15000);
            if (
              (
                await run(
                  [
                    "container",
                    "ls",
                    "-aq",
                    "--no-trunc",
                    "--filter",
                    "id=" + t.id,
                  ],
                  5000,
                )
              ).trim() !== ""
            )
              throw Error("SERVER_CLEANUP_RESIDUAL");
          } catch {
            clean = false;
          }
        }
        if (clean) cleanup = "CLEANED";
      }
    });
  } catch {
    if (result === "BLOCKED" && executionSha256) result = "INCONCLUSIVE";
  }
  const outcome = (): Result => result;
  const cleanupOutcome = (): "NOT_REQUIRED" | "CLEANED" | "UNKNOWN" => cleanup;
  if (
    outcome() === "PASS" &&
    (cleanupOutcome() !== "CLEANED" || !persisted || signal?.aborted)
  )
    result = "INCONCLUSIVE";
  try {
    if (!cleanupStarted)
      await append({
        stage: "cleanup",
        phase: "cleanup-start",
        targetSha256,
        statementSha256: null,
        result: null,
      });
    await append({
      stage: "cleanup",
      phase: "cleanup-result",
      targetSha256,
      statementSha256: null,
      result:
        cleanupOutcome() === "CLEANED"
          ? "OK"
          : cleanupOutcome() === "NOT_REQUIRED"
            ? "BLOCKED"
            : "UNKNOWN",
    });
    await append({
      stage: "cleanup",
      phase: "terminal",
      targetSha256,
      statementSha256: null,
      result:
        outcome() === "PASS"
          ? "OK"
          : outcome() === "FAIL"
            ? "FAIL"
            : outcome() === "BLOCKED"
              ? "BLOCKED"
              : "UNKNOWN",
    });
  } catch {
    result = "INCONCLUSIVE";
  }
  return {
    schemaVersion: 1,
    kind: "server-owned-rehearsal",
    runId: journal.runId,
    engine: p.family,
    version: p.version,
    image: p.image,
    sourceSha256,
    targetSha256,
    planSha256,
    executionSha256,
    stages,
    backupVerified,
    backupSha256,
    cleanup: cleanupOutcome(),
    journalPersisted: persisted,
    result: outcome(),
    release: "INCONCLUSIVE" as const,
  };
}

export async function rehearseServer(
  ...args: Parameters<typeof rehearseServerInternal>
) {
  return withOwnedRun(args[0], () => rehearseServerInternal(...args));
}
