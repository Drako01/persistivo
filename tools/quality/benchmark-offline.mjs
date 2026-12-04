import { mkdtemp, mkdir, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir, cpus, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
import { discover } from "../../dist/packages/adapters/src/discovery.js";
import { limits } from "../../dist/packages/core/src/migrations.js";
export const benchmarkPolicy = Object.freeze({
  files: 100,
  bytes: 5 * 1024 * 1024,
  statementsPerFile: 20,
  targetMs: 5000,
});
const hash = (b) => createHash("sha256").update(b).digest("hex");
export function benchmarkFixture(i) {
  if (!Number.isSafeInteger(i) || i < 0 || i >= benchmarkPolicy.files)
    throw Error("BENCHMARK_INDEX");
  const total =
    Math.floor(benchmarkPolicy.bytes / benchmarkPolicy.files) +
    (i < benchmarkPolicy.bytes % benchmarkPolicy.files ? 1 : 0);
  const sql = Array.from(
    { length: benchmarkPolicy.statementsPerFile },
    (_, j) => "CREATE TABLE bench_" + i + "_" + j + " (id integer NOT NULL);\n",
  ).join("");
  const prefix = "-- ";
  const suffix = "\n";
  return (
    prefix +
    "x".repeat(total - Buffer.byteLength(sql + prefix + suffix)) +
    suffix +
    sql
  );
}
export function summarizeBenchmark(samples) {
  if (
    !Array.isArray(samples) ||
    samples.length < 1 ||
    samples.length > 5 ||
    samples.some((n) => !Number.isFinite(n) || n < 0)
  )
    throw Error("INVALID_BENCHMARK_SAMPLES");
  const ordered = [...samples].sort((a, b) => a - b),
    ms = (n) => Math.round(n * 100) / 100;
  return {
    samplesMs: samples.map(ms),
    medianMs: ms(ordered[Math.floor((ordered.length - 1) / 2)]),
    maxMs: ms(ordered.at(-1)),
    targetMs: benchmarkPolicy.targetMs,
    targetMet: samples.every((n) => n <= benchmarkPolicy.targetMs),
  };
}
export async function measureOfflineBenchmark(iterations = 1) {
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 5)
    throw Error("BENCHMARK_ITERATION_LIMIT");
  if (
    limits.files !== benchmarkPolicy.files ||
    limits.bytes !== benchmarkPolicy.bytes
  )
    throw Error("BENCHMARK_POLICY_CHANGED");
  const root = await realpath(
      await mkdtemp(join(tmpdir(), "persistivo-benchmark-")),
    ),
    dir = join(root, "migrations");
  try {
    await mkdir(dir);
    const digests = [];
    let bytes = 0;
    for (let i = 0; i < benchmarkPolicy.files; i++) {
      const name = String(i + 1).padStart(3, "0") + "_bench.sql",
        sql = benchmarkFixture(i);
      bytes += Buffer.byteLength(sql);
      digests.push(hash(sql));
      await writeFile(join(dir, name), sql, { flag: "wx" });
    }
    if (bytes !== benchmarkPolicy.bytes) throw Error("BENCHMARK_FIXTURE_BYTES");
    const samples = [];
    const memorySamples = [];
    let resultHash = null;
    for (let i = 0; i < iterations; i++) {
      const beforeMemory = process.memoryUsage();
      const start = performance.now(),
        r = await discover(root, "migrations", "16.16"),
        elapsed = performance.now() - start;
      if (
        r.totalBytes !== bytes ||
        r.migrations.length !== benchmarkPolicy.files ||
        r.analysis.statements !==
          benchmarkPolicy.files * benchmarkPolicy.statementsPerFile ||
        r.analysis.unknownFiles !== 0 ||
        r.migrations.some((m, j) => m.sha256 !== digests[j])
      )
        throw Error("BENCHMARK_RESULT_MISMATCH");
      const digest = hash(
        JSON.stringify(
          r.migrations.map((m) => [
            m.ordinal,
            m.sha256,
            m.grammar.status,
            m.grammar.statements.length,
          ]),
        ),
      );
      if (resultHash !== null && digest !== resultHash)
        throw Error("BENCHMARK_NONDETERMINISTIC");
      resultHash = digest;
      samples.push(elapsed);
      const afterMemory = process.memoryUsage();
      memorySamples.push({
        rssBeforeBytes: beforeMemory.rss,
        rssAfterBytes: afterMemory.rss,
        heapBeforeBytes: beforeMemory.heapUsed,
        heapAfterBytes: afterMemory.heapUsed,
        processLifetimePeakRssKiB: process.resourceUsage().maxRSS,
      });
    }
    return {
      kind: "offline-benchmark",
      fixtureSha256: hash(JSON.stringify(digests)),
      resultSha256: resultHash,
      files: benchmarkPolicy.files,
      bytes,
      statements: benchmarkPolicy.files * benchmarkPolicy.statementsPerFile,
      environment: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        logicalCpus: cpus().length,
        cpu: cpus()[0]?.model ?? "unknown",
        memoryMiB: Math.floor(totalmem() / 1048576),
      },
      ...summarizeBenchmark(samples),
      memorySamples,
      memoryScope: "Process snapshots before/after each run; peak RSS is process lifetime, not isolated allocation.",
      scope:
        "synthetic 5 MiB at current 100-file cap; no production latency claim",
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--enforce"))
    throw Error("Usage: node tools/quality/benchmark-offline.mjs [--enforce]");
  const r = await measureOfflineBenchmark(3);
  console.log(JSON.stringify(r, null, 2));
  if (args[0] === "--enforce" && !r.targetMet) process.exitCode = 1;
}
