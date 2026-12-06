// Owner qualification matrix for the relational Docker engines, defined once.
// No image pulls, no prune, no release mutation. Each digest must refer to an
// already verified official image.
//
// Steps are grouped into one lane per engine. A lane runs its steps in order;
// lanes are independent (ephemeral ports, id-scoped containers, private temp
// roots) and may run concurrently.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const root = fileURLToPath(new URL("../..", import.meta.url));
export const laneNames = ["postgresql", "mysql", "mariadb", "sqlite"];

/** Every step tagged with the milestone matrix it qualifies. */
export function matrixSteps({ postgres, mysql, mariadb }) {
  for (const digest of [postgres, mysql, mariadb]) assert.match(digest ?? "", /^sha256:[a-f0-9]{64}$/);
  const servers = [["postgresql", "16.16", postgres], ["mysql", "8.4.4", mysql], ["mariadb", "11.4.5", mariadb]];
  const steps = [
    { lane: "postgresql", milestone: "m3", args: ["tools/postgres/test-fixed-sql.mjs"] },
    { lane: "postgresql", milestone: "m3", args: ["tools/postgres/test-workspace-real.mjs", "16.16", postgres] },
    { lane: "mysql", milestone: "m3", args: ["tools/relational/test-server-real.mjs", "mysql", "8.4.4", mysql] },
    { lane: "mariadb", milestone: "m3", args: ["tools/relational/test-server-real.mjs", "mariadb", "11.4.5", mariadb] },
  ];
  for (const [engine, version, digest] of servers) {
    steps.push({ lane: engine, milestone: "m3", args: ["tools/relational/test-abrupt-provisioning.mjs", engine, version, digest] });
    for (const mode of ["first", "second"])
      steps.push({ lane: engine, milestone: "m3", args: ["tools/relational/test-lost-create-reply.mjs", engine, version, digest, mode] });
  }
  steps.push(
    { lane: "postgresql", milestone: "m4", args: ["tools/postgres/test-m4-workspace-real.mjs", "16.16", postgres] },
    { lane: "mysql", milestone: "m4", args: ["tools/relational/test-m4-server-real.mjs", "mysql", "8.4.4", mysql] },
    { lane: "mariadb", milestone: "m4", args: ["tools/relational/test-m4-server-real.mjs", "mariadb", "11.4.5", mariadb] },
  );
  for (const [engine, version, digest] of [["sqlite", "native", ""], ...servers])
    steps.push({ lane: engine, milestone: "m4", args: ["tools/relational/test-m4-abrupt-checkpoint.mjs", engine, version, digest] });
  return steps;
}

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", timeout: 10000 }).trim();

function requireCleanSha() {
  assert.equal(process.platform, "linux");
  assert.notEqual(process.getuid(), 0);
  const sha = git("rev-parse", "HEAD");
  assert.equal(git("status", "--porcelain"), "", "CLEAN_SHA_REQUIRED");
  return sha;
}

function runStep(sha, label, args, write) {
  return new Promise((resolvePromise, reject) => {
    write(`${label} ${sha} ${args.join(" ")}\n`);
    const child = spawn(process.execPath, [join(root, args[0]), ...args.slice(1)],
      { cwd: root, stdio: ["ignore", "pipe", "pipe"], shell: false, timeout: 3600000 });
    child.stdout.on("data", write);
    child.stderr.on("data", write);
    child.on("error", reject);
    child.on("close", (code, signal) => {
      try {
        assert.equal(code, 0, `${args.join(" ")} exit ${code} ${signal ?? ""}`.trim());
        assert.equal(git("rev-parse", "HEAD"), sha);
        assert.equal(git("status", "--porcelain"), "");
        resolvePromise();
      } catch (error) {
        reject(error);
      }
    });
  });
}

/** Runs one lane's steps in order, streaming output. */
export async function runLane(lane, digests, { milestones = ["m3", "m4"], write = (b) => process.stdout.write(b) } = {}) {
  assert.ok(laneNames.includes(lane), "UNKNOWN_LANE");
  const sha = requireCleanSha();
  for (const step of matrixSteps(digests).filter((s) => s.lane === lane && milestones.includes(s.milestone)))
    await runStep(sha, step.milestone.toUpperCase() + "_QUALIFY", step.args, write);
  return sha;
}

/** Runs all lanes concurrently. Each lane's output is buffered and printed as
 * one block when the lane ends, so the log stays readable and every lane ends
 * before the result is decided. */
export async function runMatrix(digests, milestones = ["m3", "m4"]) {
  const sha = requireCleanSha();
  const lanes = laneNames.filter((lane) => matrixSteps(digests).some((s) => s.lane === lane && milestones.includes(s.milestone)));
  const results = await Promise.allSettled(lanes.map(async (lane) => {
    const chunks = [];
    const started = Date.now();
    try {
      await runLane(lane, digests, { milestones, write: (b) => chunks.push(Buffer.from(b)) });
    } finally {
      process.stdout.write(`\n---------- LANE ${lane} (${Math.round((Date.now() - started) / 1000)}s) ----------\n`);
      process.stdout.write(Buffer.concat(chunks));
    }
  }));
  const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`${lanes[i]}: ${r.reason?.message ?? r.reason}`] : []));
  if (failed.length) throw Error("DOCKER_MATRIX_FAILED " + failed.join("; "));
  assert.equal(git("rev-parse", "HEAD"), sha);
  return sha;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  const digestsFrom = ([postgres, mysql, mariadb]) => ({ postgres, mysql, mariadb });
  if (command === "lane" && args.length === 4) {
    await runLane(args[0], digestsFrom(args.slice(1)));
    console.log(`DOCKER_LANE_${args[0].toUpperCase()}=PASS`);
  } else throw Error("Usage: docker-matrix.mjs lane LANE POSTGRES_DIGEST MYSQL_DIGEST MARIADB_DIGEST");
}
