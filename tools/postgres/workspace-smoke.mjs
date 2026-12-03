import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  buildWorkspacePlan,
  buildWorkspaceRecovery,
} from "../../dist/packages/adapters/src/workspace-plan.js";
import {
  createWorkspaceJournal,
  readWorkspaceJournal,
} from "../../dist/packages/adapters/src/workspace-journal-store.js";
import { runWorkspaceStatements } from "../../dist/packages/adapters/src/workspace-runner.js";
import {
  workspaceSetup,
  workspaceRoleProbe,
  workspaceRoleExpected,
  workspaceSnapshotQuery,
  observeWorkspaceSnapshot,
  emptyWorkspaceModel,
} from "../../dist/packages/adapters/src/workspace-runtime-program.js";
import { observeWorkspaceData } from "../../dist/packages/adapters/src/workspace-data-evidence.js";
import { fixedPsqlSession } from "../../dist/packages/adapters/src/fixed-psql-session.js";
export async function runWorkspaceSmoke({ bin, env, socket, root }) {
  const base = [
    "-h",
    socket,
    "-p",
    "55432",
    "-d",
    "postgres",
    "-w",
    "-X",
    "-q",
    "-A",
    "-t",
    "-v",
    "ON_ERROR_STOP=1",
    "-v",
    "VERBOSITY=verbose",
  ];
  const admin = (sql) =>
    execFileSync(bin + "/psql", [...base, "-U", "postgres", "-c", sql], {
      env,
      encoding: "utf8",
      timeout: 20000,
      maxBuffer: 16384,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const project = join(root, "workspace-project");
  await mkdir(project);
  await mkdir(join(project, "migrations"));
  await writeFile(
    join(project, "persistivo.json"),
    JSON.stringify({
      schemaVersion: 1,
      engine: "postgresql",
      version: "16.16",
      directory: "migrations",
      mode: "offline",
    }),
  );
  await writeFile(
    join(project, "migrations", "001_initial.sql"),
    "CREATE TABLE orders (id integer PRIMARY KEY, reference text);\nCREATE INDEX CONCURRENTLY ref_idx ON orders (reference);\nINSERT INTO orders (id) VALUES (1);\n",
  );
  await writeFile(
    join(project, "migrations", "002_change.sql"),
    "ALTER TABLE orders ADD COLUMN active boolean;\nALTER TABLE orders RENAME COLUMN reference TO ref;\nUPDATE orders SET active=true WHERE active IS NULL;\nDROP INDEX CONCURRENTLY ref_idx;\nALTER TABLE orders DROP COLUMN active;\n",
  );
  const p = await buildWorkspacePlan(project, "persistivo.json"),
    j = await createWorkspaceJournal(project, p.planSha256, p.steps);
  // Only the harness owns this private cluster. The runner logs in directly as
  // a restricted role, never via SET ROLE on a superuser session.
  for (const sql of workspaceSetup) admin(sql);
  const restricted = (sql) =>
    execFileSync(
      bin + "/psql",
      [...base, "-U", "persistivo_workspace", "-c", sql],
      {
        env,
        encoding: "utf8",
        timeout: 20000,
        maxBuffer: 262144,
        stdio: ["ignore", "pipe", "pipe"],
      },
    ).trim();
  assert.equal(restricted(workspaceRoleProbe), workspaceRoleExpected);
  assert.equal(
    observeWorkspaceSnapshot(
      restricted(workspaceSnapshotQuery),
      emptyWorkspaceModel,
    ).matched,
    true,
  );
  const r = await runWorkspaceStatements(
    p,
    {
      open: async (allowed) =>
        fixedPsqlSession(
          spawn(bin + "/psql", [...base, "-U", "persistivo_workspace"], {
            env,
            shell: false,
            stdio: ["pipe", "pipe", "pipe"],
          }),
          allowed,
        ),
      current: async () =>
        p.planSha256 ===
        (await buildWorkspacePlan(project, "persistivo.json")).planSha256,
      cancelled: () => false,
      remaining: () => 20000,
      statementTimeoutMs: 10000,
    },
    j.append,
  );
  assert.equal(r.result, "PASS", JSON.stringify(r));
  assert.equal(r.completed, p.steps.length);
  assert.equal(p.manifest.transaction, "segmented");
  assert.equal(r.durableBoundaries, 5);
  assert.equal(r.sessionClosed, true);
  const review = await readWorkspaceJournal(
    project,
    j.runId,
    p.planSha256,
    p.steps,
  );
  assert.equal(review.claimedResult, "PASS");
  assert.equal(review.entries, p.steps.length * 2);
  assert.equal(
    observeWorkspaceSnapshot(restricted(workspaceSnapshotQuery), p.model)
      .matched,
    true,
  );
  assert.equal(
    (await observeWorkspaceData(p.data, async (sql) => restricted(sql)))
      .matched,
    true,
  );
  assert.equal(
    admin(
      "SELECT string_agg(column_name||':'||is_nullable,',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema='persistivo_workspace' AND table_name='orders';",
    ),
    "id:NO,ref:YES",
  );
  assert.equal(
    admin(
      "SELECT count(*) FROM pg_indexes WHERE schemaname='persistivo_workspace' AND indexname='ref_idx';",
    ),
    "0",
  );
  for (const sql of [
    "CREATE ROLE persistivo_forbidden",
    "CREATE TABLE public.persistivo_forbidden (id integer)",
    "CREATE TEMP TABLE persistivo_forbidden (id integer)",
    "SET ROLE postgres",
  ]) {
    assert.throws(() =>
      execFileSync(
        bin + "/psql",
        [...base, "-U", "persistivo_workspace", "-c", sql],
        {
          env,
          encoding: "utf8",
          timeout: 20000,
          maxBuffer: 16384,
          stdio: ["ignore", "pipe", "pipe"],
        },
      ),
    );
  }
  // A disconnect before COMMIT must undo every mutation. Use only the private cluster.
  const tx = fixedPsqlSession(
    spawn(bin + "/psql", [...base, "-U", "persistivo_workspace"], {
      env,
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
    }),
    [
      "BEGIN",
      'ALTER TABLE "persistivo_workspace"."orders" ADD COLUMN "transient" integer',
    ],
  );
  assert.equal((await tx.execute("BEGIN", 10000)).kind, "success");
  assert.equal(
    (
      await tx.execute(
        'ALTER TABLE "persistivo_workspace"."orders" ADD COLUMN "transient" integer',
        10000,
      )
    ).kind,
    "success",
  );
  assert.equal(await tx.close(), true);
  assert.equal(
    observeWorkspaceSnapshot(restricted(workspaceSnapshotQuery), p.model)
      .matched,
    true,
  );
  assert.equal(
    (await observeWorkspaceData(p.data, async (sql) => restricted(sql)))
      .matched,
    true,
  );
  await writeFile(
    join(project, "down.sql"),
    "ALTER TABLE orders RENAME COLUMN ref TO reference;\nCREATE INDEX CONCURRENTLY ref_idx ON orders (reference);\n",
  );
  await writeFile(
    join(project, "forward.sql"),
    "ALTER TABLE orders ADD COLUMN active boolean;\nALTER TABLE orders RENAME COLUMN reference TO ref;\nUPDATE orders SET active=true WHERE active IS NULL;\nDROP INDEX CONCURRENTLY ref_idx;\nALTER TABLE orders DROP COLUMN active;\n",
  );
  await writeFile(
    join(project, "recovery.json"),
    JSON.stringify({
      schemaVersion: 1,
      kind: "workspace-recovery-selection",
      down: "down.sql",
      forward: "forward.sql",
    }),
  );
  const recovery = await buildWorkspaceRecovery(
    project,
    "persistivo.json",
    "recovery.json",
  );
  for (const stage of [recovery.down, recovery.forward]) {
    assert.equal(
      observeWorkspaceSnapshot(
        restricted(workspaceSnapshotQuery),
        stage.baseline.schema,
      ).matched,
      true,
    );
    assert.equal(
      (
        await observeWorkspaceData(stage.baseline.data, async (sql) =>
          restricted(sql),
        )
      ).matched,
      true,
    );
    const journal = await createWorkspaceJournal(
      project,
      stage.planSha256,
      stage.steps,
    );
    const result = await runWorkspaceStatements(
      stage,
      {
        open: async (allowed) =>
          fixedPsqlSession(
            spawn(bin + "/psql", [...base, "-U", "persistivo_workspace"], {
              env,
              shell: false,
              stdio: ["pipe", "pipe", "pipe"],
            }),
            allowed,
          ),
        current: async () => {
          const latest = await buildWorkspaceRecovery(
            project,
            "persistivo.json",
            "recovery.json",
          );
          return latest[stage.manifest.stage].planSha256 === stage.planSha256;
        },
        cancelled: () => false,
        remaining: () => 20000,
        statementTimeoutMs: 10000,
      },
      journal.append,
    );
    assert.equal(result.result, "PASS", JSON.stringify(result));
    assert.equal(
      (
        await readWorkspaceJournal(
          project,
          journal.runId,
          stage.planSha256,
          stage.steps,
        )
      ).claimedResult,
      "PASS",
    );
    assert.equal(
      observeWorkspaceSnapshot(restricted(workspaceSnapshotQuery), stage.model)
        .matched,
      true,
    );
    assert.equal(
      (await observeWorkspaceData(stage.data, async (sql) => restricted(sql)))
        .matched,
      true,
    );
  }
  console.log(
    "PASS explicit down and forward recovery: exact schema and data at both boundaries",
  );
  // Intentional lock contention on an exact owned synthetic table, not an external target.
  const partial = join(root, "workspace-partial");
  await mkdir(partial);
  await mkdir(join(partial, "migrations"));
  await writeFile(
    join(partial, "persistivo.json"),
    JSON.stringify({
      schemaVersion: 1,
      engine: "postgresql",
      version: "16.16",
      directory: "migrations",
      mode: "offline",
    }),
  );
  await writeFile(
    join(partial, "migrations", "001_partial.sql"),
    "CREATE TABLE partial_canary (id integer PRIMARY KEY); CREATE INDEX CONCURRENTLY partial_ix ON partial_canary (id); ALTER TABLE partial_canary ADD COLUMN later boolean;",
  );
  const partialPlan = await buildWorkspacePlan(partial, "persistivo.json"),
    partialJournal = await createWorkspaceJournal(
      partial,
      partialPlan.planSha256,
      partialPlan.steps,
    );
  let locker;
  try {
    const failed = await runWorkspaceStatements(
      partialPlan,
      {
        open: async (allowed) => {
          const session = fixedPsqlSession(
            spawn(bin + "/psql", [...base, "-U", "persistivo_workspace"], {
              env,
              shell: false,
              stdio: ["pipe", "pipe", "pipe"],
            }),
            allowed,
          );
          return {
            execute: async (sql, ms) => {
              const result = await session.execute(sql, ms);
              if (sql === "COMMIT" && result.kind === "success" && !locker) {
                const lock =
                  'LOCK TABLE "persistivo_workspace"."partial_canary" IN SHARE MODE';
                locker = fixedPsqlSession(
                  spawn(
                    bin + "/psql",
                    [...base, "-U", "persistivo_workspace"],
                    { env, shell: false, stdio: ["pipe", "pipe", "pipe"] },
                  ),
                  ["BEGIN", lock],
                );
                assert.equal(
                  (await locker.execute("BEGIN", 10000)).kind,
                  "success",
                );
                assert.equal(
                  (await locker.execute(lock, 10000)).kind,
                  "success",
                );
              }
              return result;
            },
            close: () => session.close(),
          };
        },
        current: async () =>
          partialPlan.planSha256 ===
          (await buildWorkspacePlan(partial, "persistivo.json")).planSha256,
        cancelled: () => false,
        remaining: () => 20000,
        statementTimeoutMs: 10000,
      },
      partialJournal.append,
    );
    assert.equal(failed.result, "FAIL", JSON.stringify(failed));
    assert.equal(failed.durableBoundaries, 1);
    assert.equal(failed.potentialPartialEffect, true);
    assert.equal(failed.commitAcknowledged, false);
    assert.equal(
      (
        await readWorkspaceJournal(
          partial,
          partialJournal.runId,
          partialPlan.planSha256,
          partialPlan.steps,
        )
      ).claimedResult,
      "FAIL",
    );
  } finally {
    if (locker) assert.equal(await locker.close(), true);
  }
  assert.equal(
    restricted(
      "SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='persistivo_workspace' AND c.relname='partial_canary'",
    ),
    "1",
  );
  assert.equal(
    restricted(
      "SELECT count(*) FROM information_schema.columns WHERE table_schema='persistivo_workspace' AND table_name='partial_canary' AND column_name='later'",
    ),
    "0",
  );
  restricted('DROP TABLE "persistivo_workspace"."partial_canary"');
  assert.equal(
    observeWorkspaceSnapshot(restricted(workspaceSnapshotQuery), p.model)
      .matched,
    true,
  );
  assert.equal(
    (await observeWorkspaceData(p.data, async (sql) => restricted(sql)))
      .matched,
    true,
  );
  console.log(
    "PASS actual concurrent index failure: prior transaction persists, subsequent group never starts, exact fixture cleaned",
  );
  console.log(
    "PASS workspace migration subset: 8 real file-derived statements plus transaction boundaries and standalone concurrent DDL, all immutable checkpoints, exact final catalog, restricted login role, denied privileged operations; private cluster only.",
  );
  return p;
}
