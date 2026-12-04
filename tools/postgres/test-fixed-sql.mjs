import { runPostgresCommerce } from "../../dist/packages/adapters/src/postgres-commerce-fixture.js";
import { persistWorkspaceRehearsalSnapshot, reviewWorkspaceRehearsalSnapshots } from "../../dist/packages/adapters/src/workspace-rehearsal-snapshot.js";
// Real SQL semantics smoke on a trusted isolated Linux runner; no existing cluster or Docker qualification.
import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  lstat,
} from "node:fs/promises";
import { join } from "node:path";
import { fixtureProgram } from "../../dist/packages/adapters/src/postgres-runtime-program.js";
import {
  independentProgram,
  parseFixtureSnapshot,
  validateArchive,
} from "../../dist/packages/adapters/src/independent-backup-program.js";
import assert from "node:assert/strict";
import { runReadOnlySmoke } from "./read-only-capture-smoke.mjs";
import { runTypedSmoke } from "./typed-fixture-smoke.mjs";
import { runStatementSmoke } from "./statement-smoke.mjs";
import { runM2Semantics } from "./m2-semantics-smoke.mjs";
import { runSourceTlsSmoke } from "./source-tls-smoke.mjs";
import { runWorkspaceSmoke } from "./workspace-smoke.mjs";
import {
  workspaceBackupProgram,
  independentWorkspaceSnapshot,
} from "../../dist/packages/adapters/src/workspace-independent-program.js";
if (process.platform !== "linux" || process.getuid?.() === 0)
  throw Error("NONROOT_LINUX_REQUIRED");
const bin = "/usr/lib/postgresql/16/bin",
  root = await mkdtemp("/tmp/persistivo-pg-"),
  clusters = [];
const env = {
  PATH: bin + ":/usr/bin:/bin",
  HOME: root,
  LANG: "C",
  LC_ALL: "C",
};
function call(exe, args, timeout = 20000) {
  return execFileSync(join(bin, exe), args, {
    env,
    encoding: "utf8",
    timeout,
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
async function cluster(name) {
  const path = join(root, name),
    data = join(path, "data"),
    socket = join(path, "socket");
  await mkdir(path, { mode: 0o700 });
  await mkdir(socket, { mode: 0o700 });
  const c = { data, socket };
  clusters.push(c);
  call(
    "initdb",
    [
      "-D",
      data,
      "-U",
      "postgres",
      "--auth-local=trust",
      "--auth-host=reject",
      "--no-locale",
      "--encoding=UTF8",
    ],
    60000,
  );
  call(
    "pg_ctl",
    [
      "-D",
      data,
      "-l",
      join(path, "server.log"),
      "-o",
      "-c listen_addresses='' -c unix_socket_directories=" +
        socket +
        " -c port=55432 -c statement_timeout=20000 -c lock_timeout=3000 -c shared_buffers=16MB",
      "-w",
      "start",
    ],
    30000,
  );
  return c;
}
const sql = (c, statement) =>
  call("psql", [
    "-h",
    c.socket,
    "-p",
    "55432",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-w",
    "-X",
    "-q",
    "-A",
    "-t",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    statement,
  ]);
function program(c, args, archive) {
  const [exe, ...argv] = args;
  return call(
    exe,
    argv
      .map((v) =>
        v === "/run/postgresql"
          ? c.socket
          : v === "/tmp/persistivo-independent.dump"
            ? archive
            : v,
      )
      .concat(["-p", "55432"]),
  );
}
try {
  const a = await cluster("origin"),
    b = await cluster("destination");
  const version = sql(a, "SHOW server_version_num");
  assert.match(version, /^160\d{3}$/);
  runM2Semantics((statement) => sql(a, statement));
  const commerceSpec = {schemaVersion: 1, seed: 123, rows: 8, clock: "2026-01-02T03:04:05.000Z", profile: "duplicate-reference"};
  const commerceA = await runPostgresCommerce(commerceSpec, async (statement) => sql(a, statement));
  const commerceB = await runPostgresCommerce(commerceSpec, async (statement) => sql(b, statement));
  assert.deepEqual(commerceA, commerceB);
  console.log("PASS PostgreSQL M3 commerce fixture FK, decimal, duplicate, rollback and reproducibility");
  for (const step of fixtureProgram)
    assert.equal(sql(a, step.sql), step.expected, step.id);
  const before = parseFixtureSnapshot(sql(a, independentProgram.snapshot));
  const archive = join(root, "source.dump"),
    copy = join(root, "destination.dump");
  assert.equal(program(a, independentProgram.dump, archive), "");
  const raw = await readFile(archive);
  const observed = validateArchive(raw.toString("base64"));
  await writeFile(copy, raw, { flag: "wx", mode: 0o600 });
  raw.fill(0);
  assert.deepEqual(
    validateArchive((await readFile(copy)).toString("base64")),
    observed,
  );
  assert.equal(sql(b, independentProgram.role), "");
  assert.equal(program(b, independentProgram.restore, copy), "");
  assert.deepEqual(
    parseFixtureSnapshot(sql(b, independentProgram.snapshot)),
    before,
  );
  await runStatementSmoke({ bin, env, socket: a.socket, root });
  const workspacePlan = await runWorkspaceSmoke({
    bin,
    env,
    socket: a.socket,
    root,
  });
  await runTypedSmoke({ bin, env, socket: b.socket, root });
  await runReadOnlySmoke({ bin, env, socket: b.socket });
  const restricted = (c, statement) =>
    call("psql", [
      "-h",
      c.socket,
      "-p",
      "55432",
      "-U",
      "persistivo_workspace",
      "-d",
      "postgres",
      "-w",
      "-X",
      "-q",
      "-A",
      "-t",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      statement,
    ]);
  const snapshotBinding = {runId: "f".repeat(32), planSha256: workspacePlan.planSha256, targetSha256: "e".repeat(64)};
  await persistWorkspaceRehearsalSnapshot(root, snapshotBinding, "before", async (q) => restricted(a, q));
  await persistWorkspaceRehearsalSnapshot(root, snapshotBinding, "after", async (q) => restricted(a, q));
  const snapshotReview = await reviewWorkspaceRehearsalSnapshots(root, snapshotBinding);
  assert.equal(snapshotReview.effect, "UNCHANGED");
  assert.equal(snapshotReview.completeness, "SUPPORTED_SUBSET");
  console.log("PASS PostgreSQL M3 observed catalog and data snapshot");
  const expected = await independentWorkspaceSnapshot(
    workspacePlan,
    async (statement) => restricted(a, statement),
  );
  const workspaceArchive = join(root, "workspace-origin.dump"),
    workspaceCopy = join(root, "workspace-destination.dump");
  assert.equal(program(a, workspaceBackupProgram.dump, workspaceArchive), "");
  const workspaceBytes = await readFile(workspaceArchive),
    workspaceDigest = validateArchive(workspaceBytes.toString("base64"));
  await writeFile(workspaceCopy, workspaceBytes, { flag: "wx", mode: 0o600 });
  workspaceBytes.fill(0);
  assert.deepEqual(
    validateArchive((await readFile(workspaceCopy)).toString("base64")),
    workspaceDigest,
  );
  for (const statement of workspaceBackupProgram.role)
    assert.equal(sql(b, statement), "");
  assert.equal(program(b, workspaceBackupProgram.restore, workspaceCopy), "");
  assert.equal(sql(b, workspaceBackupProgram.revoke), "");
  assert.deepEqual(
    await independentWorkspaceSnapshot(workspacePlan, async (statement) =>
      restricted(b, statement),
    ),
    expected,
  );
  console.log(
    "PASS independent workspace backup and restore with exact restricted-role schema/data snapshots",
  );
  await runSourceTlsSmoke({ bin, env, root, clusters });
  console.log(
    "PASS PostgreSQL " +
      version +
      " fixed SQL, logical archive, independent cluster restore, exact synthetic snapshot; Docker NOT RUN",
  );
} finally {
  let safe = true;
  for (const c of clusters.reverse()) {
    const pid = await lstat(join(c.data, "postmaster.pid")).catch(() => null);
    if (pid) {
      try {
        call("pg_ctl", ["-D", c.data, "-m", "immediate", "-w", "stop"], 30000);
      } catch {
        safe = false;
      }
    }
  }
  if (safe) await rm(root, { recursive: true, force: true });
  else throw Error("CLUSTER_CLEANUP_UNKNOWN");
}
