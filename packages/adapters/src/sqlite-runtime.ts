import { sqliteLockProbe } from "./sqlite-lock-probe.js";
import {
  executionFaultAt,
  type M4ExecutionFaultMode,
} from "../../core/src/m4-policy.js";
import { OperationError } from "../../core/src/operation-failure.js";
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
import { sqliteInvariantMetric } from "./m4-bound-query.js";
import {
  verifyM4Dependencies,
  verifyCompensationBaseline,
} from "./m4-dependencies.js";
import { approveIndependentRestore } from "./m4-restore-approval.js";
import { recordRelationalPlan } from "./relational-plan-evidence.js";
import { projectionMetric } from "./integrity-projection.js";
import { checkpointRunner } from "./m4-checkpoint-runner.js";
import {
  ownedDisposable,
  useOwned,
  type OwnedDisposable,
} from "./runtime-authority.js";
import { normalizeSqliteCatalog } from "./relational-catalog-service.js";
import {
  recordRehearsalSnapshot,
  snapshotDigest,
} from "./rehearsal-snapshot.js";
import type { OperationFailure } from "../../core/src/operation-failure.js";
import { withOwnedRun, verifyOwnedRun } from "./owned-run.js";
import { ownedApproval } from "./owned-approval.js";
import { progressCounter, type RuntimeObserver } from "./operation-progress.js";
import {
  recordRelationalOwnership,
  recordRelationalProvision,
  relationalSqliteDirectoryIdentity,
} from "./relational-ownership.js";
import { createHash } from "node:crypto";
import {
  mkdtemp,
  lstat,
  open,
  unlink,
  rmdir,
  realpath,
} from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as sqlite from "node:sqlite";
// Node 22.16 ships backup; its pinned @types/node predates that export.
const nativeBackup = (
  sqlite as unknown as {
    backup?: (source: DatabaseSync, destination: string) => Promise<number>;
  }
).backup;
import {
  compileRelationalPlan,
  type RelationalPlan,
  type CompiledCheck,
  type CompiledStatement,
} from "../../core/src/relational-plan.js";
import { rootGuard } from "./runtime-journal-store.js";
import {
  createRelationalJournal,
  relationalSourceRef,
  type RelationalSourceRef,
  type RelationalEvent,
} from "./relational-journal.js";
import { readSqliteCatalog } from "./sqlite-catalog.js";
import { readLocalJson } from "./local-file.js";
import type { Approve } from "./runtime-qualification.js";

const hash = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const digest = (v: unknown) => hash(JSON.stringify(v));
type Outcome = "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE";
type Stage = "setup" | "up" | "down" | "forward";
type FileIdentity = { path: string; dev: bigint; ino: bigint };
async function ownFile(path: string): Promise<FileIdentity> {
  const file = await open(path, "wx", 0o600);
  try {
    const s = await file.stat({ bigint: true });
    if (!s.isFile() || !s.ino) throw Error("SQLITE_TARGET_IDENTITY");
    return { path, dev: s.dev, ino: s.ino };
  } finally {
    await file.close();
  }
}
async function verifyFile(file: FileIdentity) {
  const s = await lstat(file.path, { bigint: true });
  if (
    !s.isFile() ||
    s.isSymbolicLink() ||
    s.nlink !== 1n ||
    (await realpath(file.path)) !== file.path ||
    s.size > 67108864n
  )
    throw Error("SQLITE_TARGET_CHANGED");
  const handle = await open(file.path, "r");
  try {
    const actual = await handle.stat({ bigint: true });
    if (
      actual.dev !== file.dev ||
      actual.ino !== file.ino ||
      actual.nlink !== 1n ||
      actual.size !== s.size
    )
      throw Error("SQLITE_TARGET_CHANGED");
  } finally {
    await handle.close();
  }
}
function metric(db: DatabaseSync, check: CompiledCheck) {
  const raw = check.projection
    ? projectionMetric(
        check.projection,
        db
          .prepare(check.sql)
          .all()
          .map((row) => Object.values(row)),
      )
    : sqliteInvariantMetric(db, check);
  const actual =
    typeof raw === "number" && Number.isSafeInteger(raw) ? raw : null;
  return {
    id: check.id,
    expected: check.expected,
    actual,
    result:
      actual === null
        ? ("INCONCLUSIVE" as const)
        : actual === check.expected
          ? ("PASS" as const)
          : ("FAIL" as const),
  };
}
function snapshot(db: DatabaseSync, identity?: string) {
  const catalog = readSqliteCatalog(db);
  let totalRows = 0,
    totalBytes = Buffer.byteLength(JSON.stringify(catalog));
  if (totalBytes > 1048576) throw Error("SQLITE_SNAPSHOT_BUDGET");
  const rows = catalog.tables.map((t) => {
    if (
      !/^[a-z][a-z0-9_]{0,47}$/.test(t.name) ||
      t.name.startsWith("sqlite_") ||
      t.columns.some((c) => !/^[a-z][a-z0-9_]{0,47}$/.test(c.name))
    )
      throw Error("SQLITE_TARGET_SCHEMA");
    const pk = t.columns
      .filter((c) => c.primaryOrdinal > 0)
      .sort((a, b) => a.primaryOrdinal - b.primaryOrdinal);
    if (pk.length !== 1) throw Error("SQLITE_TARGET_PRIMARY");
    const quote = (v: string) => '"' + v + '"';
    const read = db.prepare(
      "SELECT " +
        t.columns.map((c) => quote(c.name)).join(",") +
        " FROM " +
        quote(t.name) +
        " ORDER BY " +
        quote(pk[0]!.name) +
        " LIMIT 1025",
    );
    read.setReadBigInts(true);
    const data = read
      .all()
      .map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            typeof value === "bigint"
              ? value >= BigInt(Number.MIN_SAFE_INTEGER) &&
                value <= BigInt(Number.MAX_SAFE_INTEGER)
                ? Number(value)
                : { integer: String(value) }
              : value,
          ]),
        ),
      );
    totalRows += data.length;
    totalBytes += Buffer.byteLength(JSON.stringify(data));
    if (totalRows > 1024 || totalBytes > 1048576)
      throw Error("SQLITE_SNAPSHOT_BUDGET");
    return { table: t.name, count: data.length, digest: digest(data) };
  });
  // The compiler never creates triggers, virtual tables, CHECK expressions or expression indexes.
  // Compare semantic typed schema rather than raw CREATE text after ALTER/DROP COLUMN.
  return {
    schemaSha256: digest(catalog.tables),
    dataSha256: digest(rows),
    tables: catalog.tables.length,
    rows: rows.reduce((n, t) => n + t.count, 0),
    ...(identity ? { catalog: normalizeSqliteCatalog(catalog, identity) } : {}),
  };
}
function integrity(db: DatabaseSync) {
  const result = db.prepare("PRAGMA integrity_check").all();
  return (
    result.length === 1 &&
    Object.values(result[0]!)[0] === "ok" &&
    db.prepare("PRAGMA foreign_key_check").all().length === 0
  );
}
function checkPlan(plan: RelationalPlan) {
  if (plan.engine !== "sqlite" || !/^3\.(?:4[5-9]|5[0-9])\./.test(plan.version))
    throw Error("SQLITE_VERSION_UNSUPPORTED");
}
async function rehearseSqliteInternal(
  root: string,
  file: string,
  approve: Approve,
  signal?: AbortSignal,
  expectedSourceSha256?: string,
  observer?: RuntimeObserver,
) {
  const source = await readLocalJson(root, file, 262144),
    plan = compileRelationalPlan(source.value);
  checkPlan(plan);
  const sourceSha256 = hash(source.bytes);
  if (
    expectedSourceSha256 !== undefined &&
    sourceSha256 !== expectedSourceSha256
  )
    throw Error("SQLITE_PLAN_CHANGED");
  const planSha256 = digest({ sourceSha256, plan }),
    guard = await rootGuard(root);
  await verifyM4Dependencies(guard.selected, plan, sourceSha256);
  const journal = await createRelationalJournal(
    guard.selected,
    "sqlite",
    planSha256,
  );
  const deadline = Date.now() + 60000;
  let targetSha256: string | null = null,
    db: DatabaseSync | undefined,
    dir: string | undefined,
    dirGuard: Awaited<ReturnType<typeof rootGuard>> | undefined;
  const owned: FileIdentity[] = [];
  let authority: OwnedDisposable | undefined;
  const stages: {
    stage: Stage;
    result: Outcome;
    rollbackVerified: boolean;
    checks: ReturnType<typeof metric>[];
    snapshot: ReturnType<typeof snapshot> | null;
    elapsedMs: number;
    partialEffects: boolean;
  }[] = [];
  let checkpointVerified = false,
    interruptedRecoveryAvailable = false;
  let result: Outcome = "BLOCKED",
    cleanup: "NOT_REQUIRED" | "CLEANED" | "UNKNOWN" = "NOT_REQUIRED",
    backupVerified = false,
    backupSha256: string | null = null,
    persisted = true,
    executionSha256: string | null = null;
  const notify = progressCounter(observer);
  const append = async (event: RelationalEvent) => {
    try {
      await journal.append(event);
      notify(
        event.stage +
          ":" +
          event.phase +
          (event.check ? ":" + event.check.id : ""),
      );
    } catch (e) {
      persisted = false;
      throw e;
    }
  };
  const active = async () => {
    if (signal?.aborted || Date.now() >= deadline)
      throw Error("SQLITE_RUN_INTERRUPTED");
    await guard.verify();
    await verifyOwnedRun(guard.selected);
    if (
      hash((await readLocalJson(guard.selected, file, 262144)).bytes) !==
      sourceSha256
    )
      throw Error("SQLITE_PLAN_CHANGED");
    await dirGuard?.verify();
    for (const f of owned) await verifyFile(f);
    if (signal?.aborted || Date.now() >= deadline)
      throw Error("SQLITE_RUN_INTERRUPTED");
  };
  const review = ownedApproval(journal.runId, deadline, approve, active);
  const statement = async (
    stage: Stage,
    sql: string,
    requireActive = true,
    sourceRef?: RelationalSourceRef,
    fault?: M4ExecutionFaultMode,
  ) => {
    const statementSha256 = hash(sql),
      base = {
        stage,
        targetSha256,
        statementSha256,
        ...(sourceRef ? { sourceRef } : {}),
      };
    if (requireActive) await active();
    await append({ ...base, phase: "intent", result: null });
    let outcome: "OK" | "FAIL" | "UNKNOWN" = "UNKNOWN";
    let failure: OperationFailure | undefined;
    try {
      if (requireActive) await active();
      else {
        await guard.verify();
        await dirGuard?.verify();
        for (const file of owned) await verifyFile(file);
      }
      if (!authority || !targetSha256) throw Error("SQLITE_AUTHORITY_BLOCKED");
      if (
        requireActive &&
        db!.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 1
      )
        throw Error("SQLITE_TARGET_PROFILE");
      await useOwned(authority, targetSha256, async () => db!.exec(sql));
      if (fault) {
        // Embedded SQLite has no network: deliberately lose the local acknowledgement.
        // The active transaction is still rolled back using the existing handle.
        if (fault === "timeout")
          await new Promise<void>((resolve) => setTimeout(resolve, 100));
        throw new OperationError(
          fault === "timeout" ? "TIMEOUT" : "DISCONNECTED",
        );
      }
      outcome = "OK";
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ERR_SQLITE_ERROR") {
        outcome = "FAIL";
        failure = "SQL";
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
    });
    if (outcome !== "OK")
      throw Error(
        outcome === "FAIL"
          ? "SQLITE_STATEMENT_FAILED"
          : "SQLITE_STATEMENT_UNKNOWN",
      );
  };
  const capture = (handle: DatabaseSync) => {
    const s = snapshot(handle, targetSha256!);
    if (!s.catalog) throw Error("SQLITE_SNAPSHOT_CATALOG");
    return { ...s, catalog: s.catalog };
  };
  const stage = async (
    stageName: Stage,
    steps: CompiledStatement[],
    checks: CompiledCheck[],
    expected?: ReturnType<typeof capture>,
  ) => {
    await active();
    const began = performance.now(),
      before = capture(db!),
      observations: ReturnType<typeof metric>[] = [];
    const binding = {
      runId: journal.runId,
      planSha256,
      targetSha256: targetSha256!,
    };
    await recordRehearsalSnapshot(
      guard.selected,
      binding,
      stageName,
      "snapshot-before",
      before,
      append,
    );
    let stageResult: Outcome = "INCONCLUSIVE",
      rollbackVerified = false,
      transaction = false,
      after: ReturnType<typeof capture> | null = null;
    try {
      await statement(stageName, "BEGIN IMMEDIATE;");
      transaction = true;
      const { checkpoint, finish } = checkpointRunner({
        policy: plan.m4,
        stage: stageName,
        targetSha256: targetSha256!,
        active,
        append,
        observations,
        metric: async (check) => {
          if (!check.lockProbe) return metric(db!, check).actual;
          if (metric(db!, check).actual !== 1) return null;
          await active();
          const file = owned[0]!;
          await verifyFile(file);
          const observed = await sqliteLockProbe(
            file,
            check.lockProbe.timeoutMs,
            signal,
            () => notify("lock:waiting:" + check.id),
            active,
          );
          await verifyFile(file);
          return observed;
        },
        snapshot: () => digest(snapshotDigest(capture(db!))),
      });
      await checkpoint(0);
      for (const [index, s] of steps.entries()) {
        await statement(
          stageName,
          s.sql,
          true,
          relationalSourceRef(
            sourceSha256,
            stageName,
            index,
            stageName === "setup" && plan.fixture
              ? plan.fixture.materializedRows + 3
              : 0,
          ),
          executionFaultAt(plan.m4, stageName, index + 1),
        );
        await checkpoint(index + 1);
      }
      await active();
      if (stageName === "setup")
        for (const probe of plan.rejectionProbes ?? []) {
          const before = capture(db!);
          const base = {
            stage: stageName,
            targetSha256,
            statementSha256: hash(probe.sql),
            expectedRejection: probe.expectedCode,
          };
          await active();
          await append({ ...base, phase: "intent", result: null });
          let code: string | undefined;
          let result: "OK" | "FAIL" | "UNKNOWN" = "UNKNOWN";
          try {
            await active();
            if (!authority || !targetSha256)
              throw Error("SQLITE_AUTHORITY_BLOCKED");
            try {
              await useOwned(authority, targetSha256, async () =>
                db!.exec(probe.sql),
              );
              result = "FAIL";
            } catch (error) {
              const e = error as NodeJS.ErrnoException & { errcode?: number };
              if (e.code !== "ERR_SQLITE_ERROR") throw error;
              code = String(e.errcode);
              result = "FAIL";
            }
            if (
              code === probe.expectedCode &&
              snapshotDigest(capture(db!)) === snapshotDigest(before)
            )
              result = "OK";
          } catch {}
          await append({
            ...base,
            phase: "observed",
            result,
            ...(result === "OK"
              ? { observedRejection: code! }
              : {
                  failure:
                    result === "FAIL" ? ("SQL" as const) : ("UNKNOWN" as const),
                }),
          });
          if (result !== "OK") throw Error("SQLITE_STATEMENT_UNKNOWN");
        }
      if (plan.m4) await finish(checks, steps.length);
      else for (const c of checks) observations.push(metric(db!, c));
      after = capture(db!);
      if (
        observations.some((c) => c.result === "FAIL") ||
        !integrity(db!) ||
        (expected && snapshotDigest(after) !== snapshotDigest(expected))
      ) {
        stageResult = "FAIL";
        throw Error("SQLITE_STAGE_MISMATCH");
      }
      if (observations.some((c) => c.result === "INCONCLUSIVE"))
        throw Error("SQLITE_METRIC_INCONCLUSIVE");
      await statement(stageName, "COMMIT;");
      transaction = false;
      await active();
      const committed = capture(db!);
      if (snapshotDigest(committed) !== snapshotDigest(after))
        throw Error("SQLITE_COMMIT_OBSERVATION_CHANGED");
      after = committed;
      stageResult = "PASS";
    } catch (e) {
      if (
        ["SQLITE_STATEMENT_FAILED", "M4_CHECKPOINT_FAILED"].includes(
          (e as Error).message,
        )
      )
        stageResult = "FAIL";
      try {
        // Rollback on the existing handle only; no automatic replay or reconnection.
        if (transaction) {
          if (persisted) await statement(stageName, "ROLLBACK;", false);
          else {
            await guard.verify();
            await verifyOwnedRun(guard.selected);
            await dirGuard?.verify();
            for (const file of owned) await verifyFile(file);
            db!.exec("ROLLBACK;");
          }
          rollbackVerified =
            snapshotDigest(capture(db!)) === snapshotDigest(before) &&
            integrity(db!);
        }
      } catch {}
      // Preserve the observed post-failure state, not the uncommitted snapshot.
      try {
        await dirGuard?.verify();
        for (const file of owned) await verifyFile(file);
        after = capture(db!);
      } catch {
        after = null;
      }
    }
    try {
      await recordRehearsalSnapshot(
        guard.selected,
        binding,
        stageName,
        "snapshot-after",
        after,
        append,
      );
    } catch {
      stageResult = "INCONCLUSIVE";
    }
    stages.push({
      stage: stageName,
      result: stageResult,
      rollbackVerified,
      checks: observations,
      snapshot: after,
      elapsedMs: Math.max(0, Math.round(performance.now() - began)),
      partialEffects: stageResult !== "PASS" && !rollbackVerified,
    });
    if (stageResult !== "PASS") {
      result = stageResult;
      throw Error("SQLITE_STAGE_STOPPED");
    }
    return after!;
  };
  try {
    const planArtifactSha256 = await recordRelationalPlan(
      guard.selected,
      { runId: journal.runId, planSha256, sourceSha256 },
      plan,
      null,
    );
    await append({
      stage: "provision",
      phase: "start",
      planArtifactSha256,
      targetSha256: null,
      statementSha256: null,
      result: null,
    });
    await review("provision", {
      planSha256,
      sourceSha256,
      projectSha256: hash(guard.selected),
      ...(plan.fixture ? { fixtureSha256: digest(plan.fixture) } : {}),
      engine: plan.engine,
      version: plan.version,
      policy: plan.policy,
      program: plan,
      limits: {
        seconds: 60,
        diskBytes: 67108864,
        maxStatements: 128,
        maxRows: 1024,
      },
      source: "synthetic-only",
    });
    const provision = {
      stage: "provision" as const,
      targetSha256: null,
      statementSha256: digest({
        runId: journal.runId,
        action: "create-owned-file-pair",
      }),
    };
    await append({ ...provision, phase: "provision-intent", result: null });
    cleanup = "UNKNOWN";
    await active();
    dir = await mkdtemp(join(guard.selected, ".persistivo-sqlite-"));
    dirGuard = await rootGuard(dir);
    const directory =
      process.platform === "win32"
        ? undefined
        : await relationalSqliteDirectoryIdentity(dir);
    const recordProvision = () =>
      recordRelationalProvision(
        guard.selected,
        journal.runId,
        sourceSha256,
        planSha256,
        {
          kind: "sqlite",
          directory: directory!,
          targets: owned.map((o) => ({
            name: o.path,
            dev: String(o.dev),
            ino: String(o.ino),
          })),
        },
      );
    if (process.platform !== "win32") await recordProvision();
    await active();
    const origin = await ownFile(join(dir, "origin.db"));
    owned.push(origin);
    if (process.platform !== "win32") await recordProvision();
    await active();
    const destination = await ownFile(join(dir, "restored.db"));
    owned.push(destination);
    if (process.platform !== "win32") await recordProvision();
    await append({ ...provision, phase: "provision-result", result: "OK" });
    const identities = owned.map((o) => ({
      name: o.path,
      dev: String(o.dev),
      ino: String(o.ino),
    }));
    const preparedTargetSha256 = digest(identities);
    if (process.platform !== "win32")
      interruptedRecoveryAvailable = await recordRelationalOwnership(
        guard.selected,
        journal.runId,
        sourceSha256,
        planSha256,
        preparedTargetSha256,
        {
          kind: "sqlite",
          directory: directory!,
          targets: identities,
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
      program: plan,
      cleanup: "exact-owned-files-only",
      deadline,
    });
    authority = await ownedDisposable(targetSha256, async () => {
      await guard.verify();
      await verifyOwnedRun(guard.selected);
      await dirGuard!.verify();
      for (const f of owned) await verifyFile(f);
    });
    db = new DatabaseSync(origin.path, {
      allowExtension: false,
      enableForeignKeyConstraints: true,
    });
    db.exec(
      "PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1000; PRAGMA journal_mode=" +
        (plan.journalMode === "wal" ? "WAL" : "DELETE") +
        "; PRAGMA synchronous=FULL; PRAGMA max_page_count=16384; PRAGMA wal_autocheckpoint=32;",
    );
    if (
      db.prepare("PRAGMA journal_mode").get()?.journal_mode !== plan.journalMode
    )
      throw Error("SQLITE_JOURNAL_MODE");
    const version = db
      .prepare("SELECT sqlite_version() AS version")
      .get()?.version;
    if (
      version !== plan.version ||
      db.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 1
    )
      throw Error("SQLITE_TARGET_PROFILE");
    const baseline = await stage("setup", plan.setup, plan.beforeChecks);
    await verifyM4Dependencies(guard.selected, plan, sourceSha256);
    verifyCompensationBaseline(plan, baseline);
    const up = await stage("up", plan.up, plan.afterChecks);
    if (plan.down.length) {
      await stage("down", plan.down, plan.beforeChecks, baseline);
      await stage("forward", plan.forward, plan.afterChecks, up);
    }
    await active();
    if (plan.journalMode === "wal") {
      const checkpoint = db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
      if (
        checkpoint?.busy !== 0 ||
        checkpoint.log !== 0 ||
        checkpoint.checkpointed !== 0
      )
        throw Error("SQLITE_CHECKPOINT_BLOCKED");
      checkpointVerified = true;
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
              originSha256: digest({
                path: origin.path,
                dev: String(origin.dev),
                ino: String(origin.ino),
              }),
              destinationSha256: digest({
                path: destination.path,
                dev: String(destination.dev),
                ino: String(destination.ino),
              }),
            },
            approve,
            active,
            deadline,
          ),
        }
      : {};
    let backupTransfer: BackupTransferEvidence | undefined;
    const backupSha = hash("sqlite-native-backup-v1");
    await append({
      stage: "backup",
      phase: "intent",
      targetSha256,
      statementSha256: backupSha,
      ...recoveryBinding,
      result: null,
    });
    try {
      if (typeof nativeBackup !== "function")
        throw Error("SQLITE_BACKUP_UNSUPPORTED");
      await verifyFile(destination);
      if ((await lstat(destination.path)).size !== 0)
        throw Error("M4_RESTORE_TARGET_NOT_EMPTY");
      const fault = plan.m4?.backupFault;
      const identity = digest({
        path: destination.path,
        dev: String(destination.dev),
        ino: String(destination.ino),
      });
      checkRestoreTarget(identity, identity, fault);
      await nativeBackup(db, destination.path);
      await active();
      if (plan.m4) {
        const h = await open(destination.path, "r+");
        try {
          const stat = await h.stat({ bigint: true });
          if (
            stat.dev !== destination.dev ||
            stat.ino !== destination.ino ||
            stat.nlink !== 1n ||
            stat.size > 67108864n
          )
            throw Error("SQLITE_TARGET_CHANGED");
          const bytes = await h.readFile(),
            expected = hash(bytes);
          backupSha256 = expected;
          const transferred =
            fault?.kind === "archive-corruption"
              ? corruptArchive(bytes)
              : fault?.kind === "archive-truncation"
                ? truncateArchive(bytes)
                : bytes;
          if (
            fault?.kind === "archive-corruption" ||
            fault?.kind === "archive-truncation"
          ) {
            await h.write(transferred, 0, transferred.length, 0);
            await h.truncate(transferred.length);
            await h.sync();
          }
          const limit = fault?.kind === "storage-budget" ? 1 : 67108864;
          backupTransfer = observeBackupTransfer(
            transferred,
            expected,
            limit,
            bytes.length,
          );
          checkBackupTransfer(transferred, expected, limit, bytes.length);
        } finally {
          await h.close();
        }
      }
      // The native backup can preserve WAL in the restored file header. Open only the
      // verified owned destination, normalize its journal mode, then verify read-only.
      const restored = new DatabaseSync(destination.path, {
        allowExtension: false,
        enableForeignKeyConstraints: true,
      });
      try {
        restored.exec("PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1000;");
        if (
          restored.prepare("PRAGMA journal_mode=DELETE").get()?.journal_mode !==
          "delete"
        )
          throw Error("SQLITE_RESTORE_JOURNAL");
        await injectIncompleteRestore(
          fault,
          "sqlite",
          async (q) => {
            if (q.startsWith("SELECT"))
              return String(
                Object.values(restored.prepare(q).get() ?? {})[0] ?? "",
              );
            restored.exec(q);
            return "";
          },
          active,
        );
        restored.exec("PRAGMA query_only=ON;");
        backupVerified =
          integrity(restored) &&
          snapshotDigest(capture(restored)) === snapshotDigest(up) &&
          plan.afterChecks.every((c) => metric(restored, c).result === "PASS");
        if (fault && backupVerified) {
          backupVerified = false;
          throw Error("M4_FAULT_NOT_OBSERVED");
        }
      } finally {
        restored.close();
      }
      await active();
      const backupHandle = await open(destination.path, "r");
      try {
        const before = await backupHandle.stat({ bigint: true });
        if (
          before.dev !== destination.dev ||
          before.ino !== destination.ino ||
          before.nlink !== 1n ||
          before.size < 1n ||
          before.size > 67108864n
        )
          throw Error("SQLITE_BACKUP_IDENTITY");
        const bytes = await backupHandle.readFile();
        const after = await backupHandle.stat({ bigint: true });
        if (
          BigInt(bytes.length) !== before.size ||
          after.size !== before.size ||
          after.mtimeNs !== before.mtimeNs ||
          after.ctimeNs !== before.ctimeNs
        )
          throw Error("SQLITE_BACKUP_CHANGED");
        if (!plan.m4) backupSha256 = hash(bytes);
      } finally {
        await backupHandle.close();
      }
      await active();
      await append({
        stage: "backup",
        phase: "observed",
        targetSha256,
        statementSha256: backupSha,
        ...recoveryBinding,
        ...(backupTransfer ? { backupTransfer } : {}),
        result: backupVerified ? "OK" : "FAIL",
      });
      result = backupVerified ? "PASS" : "FAIL";
    } catch (error) {
      result = knownBackupFault(error) ? "FAIL" : "INCONCLUSIVE";
      try {
        await append({
          stage: "backup",
          phase: "observed",
          targetSha256,
          statementSha256: backupSha,
          ...recoveryBinding,
          ...(backupTransfer ? { backupTransfer } : {}),
          result: result === "FAIL" ? "FAIL" : "UNKNOWN",
        });
      } catch {}
    }
  } catch {
    if (result === "BLOCKED" && executionSha256) result = "INCONCLUSIVE";
  } finally {
    try {
      await append({
        stage: "cleanup",
        phase: "cleanup-start",
        targetSha256,
        statementSha256: null,
        result: null,
      });
    } catch {}
    try {
      if (db && plan.journalMode === "wal") {
        await verifyOwnedRun(guard.selected);
        await dirGuard?.verify();
        for (const f of owned) await verifyFile(f);
        if (
          db.prepare("PRAGMA journal_mode=DELETE").get()?.journal_mode !==
          "delete"
        )
          throw Error("SQLITE_CLEANUP_CHECKPOINT");
      }
    } catch {
      result = "INCONCLUSIVE";
    } finally {
      try {
        db?.close();
      } catch {
        result = "INCONCLUSIVE";
      }
    }
    if (dir && dirGuard) {
      try {
        await guard.verify();
        await dirGuard.verify();
        for (const f of owned) {
          await verifyOwnedRun(guard.selected);
          await verifyFile(f);
          await unlink(f.path);
        }
        await dirGuard.verify();
        await verifyOwnedRun(guard.selected);
        await rmdir(dir);
        cleanup = "CLEANED";
      } catch {
        cleanup = "UNKNOWN";
      }
    }
    if (
      result === "PASS" &&
      (cleanup !== "CLEANED" || !persisted || signal?.aborted)
    )
      result = "INCONCLUSIVE";
    try {
      await append({
        stage: "cleanup",
        phase: "cleanup-result",
        targetSha256,
        statementSha256: null,
        result:
          cleanup === "CLEANED"
            ? "OK"
            : cleanup === "NOT_REQUIRED"
              ? "BLOCKED"
              : "UNKNOWN",
      });
      await append({
        stage: "cleanup",
        phase: "terminal",
        ...(signal?.aborted ? { cancelled: true as const } : {}),
        targetSha256,
        statementSha256: null,
        result:
          result === "PASS"
            ? "OK"
            : result === "FAIL"
              ? "FAIL"
              : result === "BLOCKED"
                ? "BLOCKED"
                : "UNKNOWN",
      });
    } catch {
      result = "INCONCLUSIVE";
    }
  }
  return {
    schemaVersion: 1,
    kind: "sqlite-owned-rehearsal",
    runId: journal.runId,
    sourceSha256,
    targetSha256,
    backupSha256,
    planSha256,
    executionSha256,
    engine: plan.engine,
    version: plan.version,
    stages,
    backupVerified,
    checkpointVerified,
    interruptedRecoveryAvailable,
    journalMode: plan.journalMode,
    cleanup,
    journalPersisted: persisted,
    result,
    release: "INCONCLUSIVE" as const,
  };
}

export async function rehearseSqlite(
  ...args: Parameters<typeof rehearseSqliteInternal>
) {
  return withOwnedRun(args[0], () => rehearseSqliteInternal(...args));
}
