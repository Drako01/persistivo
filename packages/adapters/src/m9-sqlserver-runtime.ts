import { notifyM9Progress, type M9ProgressObserver } from "./m9-progress.js";
import { relationalFailure } from "../../core/src/relational-failure.js";
import { randomBytes } from "node:crypto";
import { compileSqlServerFixturePlan } from "../../core/src/sqlserver-fixture-plan.js";
import {
  sqlServerRuntimePolicy,
  inspectSqlServerImage,
  sqlServerCreateArgs,
  verifySqlServerTarget,
  verifySqlServerLive,
  sqlServerClientArgs,
  sqlServerPasswordArgs,
} from "../../core/src/sqlserver-runtime-policy.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import type { OwnedTarget } from "../../core/src/docker-inspection.js";
import { withLocalDocker, type DockerCommand } from "./docker-local.js";
import { daemonObservation, hash } from "./runtime-preflight.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { withOwnedRun, verifyOwnedRun } from "./owned-run.js";
import { ownedApproval } from "./owned-approval.js";
import { provisionOwnedTarget } from "./provision-owned-target.js";
import { ownedDisposable, useOwned } from "./runtime-authority.js";
import { privateStore } from "./workspace-owned-recovery.js";
import { publishPrivateReceipt } from "./private-receipt-publication.js";
import type { Approve } from "./runtime-qualification.js";
import { readOwnedArchive, writeOwnedArchive } from "./m9-native-archive.js";
import {
  runIndependentM9,
  transferReview,
  verifyTransfer,
  type TransferMode,
} from "./m9-independent.js";

const digest = (value: unknown) => hash(JSON.stringify(value));
const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function runSqlServerFixture(
  root: string,
  file: string,
  imageDigest: string,
  approve: Approve,
  signal: AbortSignal | undefined,
  mode: TransferMode,
  observer?: M9ProgressObserver,
) {
  await verifyOwnedRun(root);
  const guard = await rootGuard(root);
  const raw = await readLocalJson(guard.selected, file, 16384);
  const compiled = compileSqlServerFixturePlan(raw.value);
  const policy = sqlServerRuntimePolicy(compiled.plan.version, imageDigest);
  const sourceSha256 = hash(raw.bytes);
  const planSha256 = digest({ sourceSha256, compiled, policy });
  verifyTransfer(mode, sourceSha256, planSha256);
  const transfer = transferReview(mode);
  const runId = randomBytes(16).toString("hex");
  const nonce = randomBytes(16).toString("hex");
  const deadline = mode.kind === "none" ? Date.now() + 300000 : mode.deadline;
  const active = async () => {
    if (signal?.aborted || Date.now() >= deadline)
      throw Error("SQLSERVER_INTERRUPTED");
    await guard.verify();
    await verifyOwnedRun(guard.selected);
    if (
      hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
      sourceSha256
    )
      throw Error("SQLSERVER_PLAN_CHANGED");
  };
  const review = ownedApproval(runId, deadline, approve, active);
  const privateReceipts = await privateStore();
  let seq = 0,
    previousSha256: string | null = null;
  const state: {
    result: "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE";
    cleanup: "NOT_REQUIRED" | "CLEANED" | "UNKNOWN";
  } = { result: "BLOCKED", cleanup: "NOT_REQUIRED" };
  let target: OwnedTarget | undefined;
  let attempted = false;
  let targetRecorded = false;
  let journalPersisted = true;
  let reason: ReturnType<typeof relationalFailure> | null = null;
  const stages: {
    name: string;
    checks: {
      id: string;
      expected: number;
      actual: number;
      result: "PASS" | "FAIL";
    }[];
  }[] = [];
  const append = async (event: Record<string, unknown>) => {
    if (!journalPersisted || seq >= 128)
      throw Error("SQLSERVER_JOURNAL_BLOCKED");
    try {
      const entry = {
        schemaVersion: 1,
        kind: "sqlserver-owned-checkpoint",
        runId,
        seq: seq + 1,
        previousSha256,
        planSha256,
        at: new Date().toISOString(),
        event,
      };
      const bytes = JSON.stringify(entry) + "\n";
      await guard.verify();
      await verifyOwnedRun(guard.selected);
      await publishRuntimeArtifact(
        guard.selected,
        "m9-mssql-" + runId + "-" + String(seq + 1).padStart(3, "0") + ".json",
        bytes,
        guard,
      );
      previousSha256 = hash(bytes);
      seq++;
    } catch (error) {
      journalPersisted = false;
      throw error;
    }
    notifyM9Progress(observer, event, seq);
  };
  await append({
    phase: "review",
    sourceSha256,
    version: policy.version,
    imageDigest: policy.digest,
    ...transfer,
  });
  try {
    await withLocalDocker(async (run) => {
      const daemon = await daemonObservation(run);
      if (!daemon.ready) throw Error("SQLSERVER_DAEMON_BLOCKED");
      const call: DockerCommand = async (args, timeout, input) => {
        await active();
        return run(
          args,
          Math.max(1, Math.min(timeout, deadline - Date.now())),
          input,
          signal,
        );
      };
      const inspect = async (t: OwnedTarget, transport: DockerCommand = call) =>
        parseStrictJson(await transport(["container", "inspect", t.id], 10000));
      const verify = async (
        t: OwnedTarget,
        running: boolean,
        transport: DockerCommand = call,
      ) => {
        const observed = await daemonObservation(transport);
        if (
          !observed.ready ||
          observed.id !== daemon.id ||
          verifySqlServerTarget(await inspect(t, transport), t) !== running
        )
          throw Error("SQLSERVER_TARGET_CHANGED");
      };
      const image = inspectSqlServerImage(
        parseStrictJson(await call(["image", "inspect", policy.image], 10000)),
        policy,
      );
      const binding = {
        runId,
        projectSha256: hash(guard.selected),
        sourceSha256,
        planSha256,
        daemonSha256: hash(daemon.id),
        pid: process.pid,
        imageId: image,
        nonce,
      };
      try {
        const provisionApprovalSha256 = await review("provision", {
          engine: "sqlserver",
          version: policy.version,
          imageDigest: policy.digest,
          imageId: image,
          planSha256,
          license: "developer-nonproduction",
          network: "none",
          cpu: 2,
          memoryMiB: 2048,
          syntheticOnly: true,
          ...transfer,
          acceptDeveloperLicense: true,
          localSelfSignedTls: true,
          licenseTerms:
            "https://learn.microsoft.com/sql/linux/quickstart-install-connect-docker?view=sql-server-ver16",
        });
        await append({
          phase: "provision-approved",
          approvalSha256: provisionApprovalSha256,
        });
        const t = await provisionOwnedTarget({
          imageId: image,
          nonce,
          intent: async () => {
            await publishPrivateReceipt(
              privateReceipts,
              "m9-mssql-" + runId + "-intent.json",
              JSON.stringify({ ...binding, targetId: null }) + "\n",
            );
            await append({ phase: "create-intent", imageSha256: hash(image) });
          },
          current: active,
          create: async () => {
            attempted = true;
            state.cleanup = "UNKNOWN";
            return call(sqlServerCreateArgs(image, nonce), 30000);
          },
          observed: (owned) => {
            target = owned;
          },
          verify: (owned) => verify(owned, false),
          receipt: async (owned) => {
            await publishPrivateReceipt(
              privateReceipts,
              "m9-mssql-" + runId + "-target.json",
              JSON.stringify({ ...binding, targetId: owned.id }) + "\n",
            );
            await append({ phase: "created", targetSha256: hash(owned.id) });
            targetRecorded = true;
          },
        });
        if (
          mode.kind === "destination" &&
          hash(t.id) === mode.captured.binding.targetSha256
        )
          throw Error("M9_RESTORE_TARGET_REUSED");
        await call(["container", "start", t.id], 30000);
        await verify(t, true);
        const live = async () => {
          await verify(t, true);
          const shell = (code: string) =>
            call(["container", "exec", t.id, "/bin/sh", "-ec", code], 5000);
          verifySqlServerLive(
            await shell("cat /proc/1/mountinfo"),
            await shell("ls -1 /sys/class/net"),
            await shell("cat /proc/1/status"),
            await shell(
              "cat /sys/fs/cgroup/cpu.max /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.swap.max /sys/fs/cgroup/pids.max",
            ),
          );
        };
        const authority = await ownedDisposable(digest(t), live);
        const archiveCall: DockerCommand = (args, timeout, input) =>
          useOwned(authority, digest(t), () => call(args, timeout, input));
        const saPassword = "Aa9!" + randomBytes(32).toString("hex");
        const runnerPassword = "Aa9!" + randomBytes(32).toString("hex");
        await append({ phase: "bootstrap-intent" });
        await useOwned(authority, digest(t), () =>
          call(sqlServerPasswordArgs(t.id), 5000, saPassword + "\n"),
        );
        const sql = (
          role: "sa" | "persistivo_runner",
          database: "master" | "persistivo_fixture",
          statement: string,
        ) =>
          useOwned(authority, digest(t), () =>
            call(
              sqlServerClientArgs(t.id, role, database),
              25000,
              (role === "sa" ? saPassword : runnerPassword) +
                "\nSET NOCOUNT ON; SET XACT_ABORT ON; SET LOCK_TIMEOUT 2000;\nGO\n" +
                statement +
                "\nGO\n",
            ),
          );
        let ready = false;
        for (let i = 0; i < 25; i++) {
          await active();
          try {
            if (
              (
                await sql(
                  "sa",
                  "master",
                  "SELECT CONVERT(varchar(32),SERVERPROPERTY('ProductVersion'));",
                )
              ).trim() === policy.version
            ) {
              ready = true;
              break;
            }
          } catch {
            await active();
            await pause(1000);
          }
        }
        if (!ready) throw Error("SQLSERVER_READY_OR_VERSION_BLOCKED");
        const edition = (
          await sql(
            "sa",
            "master",
            "SELECT CONVERT(varchar(128),SERVERPROPERTY('Edition'));",
          )
        ).trim();
        if (!/^Developer Edition(?:\s|\(|$)/i.test(edition))
          throw Error("SQLSERVER_EDITION_MISMATCH");
        const executionApprovalSha256 = await review("execute", {
          engine: "sqlserver",
          targetSha256: hash(t.id),
          planSha256,
          sourceSha256,
          fixtureSha256: digest(compiled.setup),
          phases:
            mode.kind === "destination"
              ? ["restore"]
              : ["setup", "up", "down", "forward"],
          license: "developer-nonproduction",
          localSelfSignedTls: true,
          independentRestore: mode.kind !== "none",
          ...transfer,
        });
        await append({
          phase: "execute-approved",
          approvalSha256: executionApprovalSha256,
        });
        if (mode.kind === "destination") {
          if (
            (
              await sql(
                "sa",
                "master",
                "SELECT COUNT(*) FROM sys.databases WHERE name=N'persistivo_fixture';",
              )
            ).trim() !== "0"
          )
            throw Error("M9_RESTORE_DATABASE_EXISTS");
          const archive = mode.captured.archive;
          await append({
            phase: "restore-intent",
            archiveSha256: archive.sha256,
          });
          await writeOwnedArchive(archiveCall, t.id, "sqlserver", archive);
          await sql(
            "sa",
            "master",
            "RESTORE VERIFYONLY FROM DISK=N'/tmp/persistivo-fixture.bak' WITH CHECKSUM;",
          );
          await sql(
            "sa",
            "master",
            "RESTORE DATABASE [persistivo_fixture] FROM DISK=N'/tmp/persistivo-fixture.bak' WITH CHECKSUM, RECOVERY;",
          );
          await append({
            phase: "restore-observed",
            archiveSha256: archive.sha256,
          });
        } else
          await sql("sa", "master", "CREATE DATABASE [persistivo_fixture];");
        await sql(
          "sa",
          "master",
          "CREATE LOGIN [persistivo_runner] WITH PASSWORD=N'" +
            runnerPassword +
            "', CHECK_POLICY=ON;",
        );
        if (mode.kind === "destination")
          await sql(
            "sa",
            "persistivo_fixture",
            "ALTER USER [persistivo_runner] WITH LOGIN=[persistivo_runner];",
          );
        else {
          await sql(
            "sa",
            "persistivo_fixture",
            "CREATE USER [persistivo_runner] FOR LOGIN [persistivo_runner];",
          );
          await sql(
            "sa",
            "persistivo_fixture",
            "CREATE SCHEMA [fixture] AUTHORIZATION [dbo];",
          );
        }
        await sql(
          "sa",
          "persistivo_fixture",
          "GRANT CREATE TABLE TO [persistivo_runner];" +
            "GRANT SELECT,INSERT,UPDATE,DELETE,ALTER,REFERENCES ON SCHEMA::[fixture] TO [persistivo_runner];",
        );
        const identity = (
          await sql(
            "persistivo_runner",
            "persistivo_fixture",
            "SELECT CONCAT(SUSER_SNAME(),N'|',USER_NAME(),N'|',DB_NAME(),N'|',IS_SRVROLEMEMBER(N'sysadmin'),N'|',IS_MEMBER(N'db_owner'));",
          )
        ).trim();
        if (
          identity !==
          "persistivo_runner|persistivo_runner|persistivo_fixture|0|0"
        )
          throw Error("SQLSERVER_ROLE_MISMATCH");
        await append({
          phase: "bootstrap-observed",
          roleVerified: true,
          versionVerified: true,
        });
        const phasePlans =
          mode.kind === "destination"
            ? [{ name: "restore", commands: [], checks: compiled.afterChecks }]
            : [
                {
                  name: "setup",
                  commands: compiled.setup,
                  checks: compiled.beforeChecks,
                },
                {
                  name: "up",
                  commands: compiled.up,
                  checks: compiled.afterChecks,
                },
                {
                  name: "down",
                  commands: compiled.down,
                  checks: compiled.beforeChecks,
                },
                {
                  name: "forward",
                  commands: compiled.forward,
                  checks: compiled.afterChecks,
                },
              ];
        state.result = "INCONCLUSIVE";
        for (const phase of phasePlans) {
          const stage: (typeof stages)[number] = {
            name: phase.name,
            checks: [],
          };
          stages.push(stage);
          for (const [i, command] of phase.commands.entries()) {
            await active();
            const statementSha256 = digest(command);
            await append({
              phase: "statement-intent",
              stage: phase.name,
              ordinal: i + 1,
              statementSha256,
            });
            await sql("persistivo_runner", "persistivo_fixture", command);
            await append({
              phase: "statement-observed",
              stage: phase.name,
              ordinal: i + 1,
              statementSha256,
            });
          }
          for (const check of phase.checks) {
            await active();
            const raw = (
              await sql("persistivo_runner", "persistivo_fixture", check.sql)
            ).trim();
            if (!/^-?(?:0|[1-9]\d{0,14})$/.test(raw))
              throw Error("SQLSERVER_CHECK_INVALID");
            const actual = Number(raw);
            if (!Number.isSafeInteger(actual))
              throw Error("SQLSERVER_CHECK_INVALID");
            const outcome = actual === check.expected ? "PASS" : "FAIL";
            const observation = {
              id: check.id,
              expected: check.expected,
              actual,
              result: outcome,
            } as const;
            stage.checks.push(observation);
            await append({
              phase: "check-observed",
              stage: phase.name,
              ...observation,
            });
          }
          if (
            phase.name === "setup" &&
            stage.checks.some((check) => check.result === "FAIL")
          ) {
            state.result = "BLOCKED";
            break;
          }
        }
        if (state.result !== "BLOCKED")
          state.result = stages.every((stage) =>
            stage.checks.every((check) => check.result === "PASS"),
          )
            ? "PASS"
            : "FAIL";
        if (mode.kind === "origin" && state.result === "PASS") {
          state.result = "INCONCLUSIVE";
          await append({ phase: "backup-intent" });
          await sql(
            "sa",
            "master",
            "BACKUP DATABASE [persistivo_fixture] TO DISK=N'/tmp/persistivo-fixture.bak' WITH COPY_ONLY, COMPRESSION, CHECKSUM;",
          );
          await sql(
            "sa",
            "master",
            "RESTORE VERIFYONLY FROM DISK=N'/tmp/persistivo-fixture.bak' WITH CHECKSUM;",
          );
          const archive = await readOwnedArchive(
            archiveCall,
            t.id,
            "sqlserver",
          );
          try {
            await append({
              phase: "backup-observed",
              archiveSha256: archive.sha256,
              bytes: archive.bytes.length,
            });
            mode.capture({
              archive,
              binding: { sourceSha256, planSha256, targetSha256: hash(t.id) },
            });
          } catch (error) {
            archive.bytes.fill(0);
            throw error;
          }
          state.result = "PASS";
        }
      } finally {
        // Cleanup is restricted to the exact freshly observed target. Unknown
        // create results are retained in the private intent, never retried.
        if (target) {
          try {
            await guard.verify();
            await verifyOwnedRun(guard.selected);
            const observed = await daemonObservation(run);
            if (!observed.ready || observed.id !== daemon.id)
              throw Error("SQLSERVER_DAEMON_CHANGED");
            const current = verifySqlServerTarget(
              await inspect(target, run),
              target,
            );
            if (current)
              await run(["container", "stop", "--time", "2", target.id], 10000);
            await verify(target, false, run);
            await run(["container", "rm", target.id], 10000);
            const remaining = await run(
              [
                "container",
                "ls",
                "-a",
                "--no-trunc",
                "--filter",
                "id=" + target.id,
                "--format",
                "{{.ID}}",
              ],
              10000,
            );
            if (remaining.trim()) throw Error("SQLSERVER_CLEANUP_UNVERIFIED");
            const finalDaemon = await daemonObservation(run);
            if (!finalDaemon.ready || finalDaemon.id !== daemon.id)
              throw Error("SQLSERVER_DAEMON_CHANGED");
            state.cleanup = targetRecorded ? "CLEANED" : "UNKNOWN";
          } catch (error) {
            state.cleanup = "UNKNOWN";
            reason = relationalFailure(error);
          }
        } else if (attempted) state.cleanup = "UNKNOWN";
      }
    });
  } catch (error) {
    reason = relationalFailure(error);
    state.result =
      reason === "APPROVAL_DENIED" && !attempted ? "BLOCKED" : "INCONCLUSIVE";
  }
  if (state.cleanup === "UNKNOWN" || signal?.aborted || !journalPersisted)
    state.result = "INCONCLUSIVE";
  if (signal?.aborted) reason = "INTERRUPTED";
  else if (!journalPersisted) reason = "JOURNAL";
  else if (state.cleanup === "UNKNOWN" && !reason) reason = "UNCERTAIN";
  try {
    await append({
      phase: "terminal",
      result: state.result,
      cleanup: state.cleanup,
      cancelled: signal?.aborted === true,
      reason,
    });
  } catch {
    state.result = "INCONCLUSIVE";
    reason = "JOURNAL";
  }
  return {
    kind: "sqlserver-owned-rehearsal",
    runId,
    planSha256,
    sourceSha256,
    version: policy.version,
    result: state.result,
    cleanup: state.cleanup,
    reason,
    journalPersisted,
    stages,
    license: "developer-nonproduction",
    independentRestore: false,
    release: "INCONCLUSIVE",
    executable: false,
  };
}

export function rehearseSqlServerFixture(
  root: string,
  file: string,
  imageDigest: string,
  approve: Approve,
  signal?: AbortSignal,
  observer?: M9ProgressObserver,
) {
  return withOwnedRun(root, () =>
    runSqlServerFixture(
      root,
      file,
      imageDigest,
      approve,
      signal,
      { kind: "none" },
      observer,
    ),
  );
}
export function rehearseSqlServerFixtureIndependent(
  root: string,
  file: string,
  imageDigest: string,
  approve: Approve,
  signal?: AbortSignal,
  observer?: M9ProgressObserver,
) {
  return withOwnedRun(root, () =>
    runIndependentM9(
      (mode) =>
        runSqlServerFixture(
          root,
          file,
          imageDigest,
          approve,
          signal,
          mode,
          observer,
        ),
      signal,
    ),
  );
}
