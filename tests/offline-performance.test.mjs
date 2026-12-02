import assert from "node:assert/strict";
import { test } from "node:test";
import {
  benchmarkPolicy,
  benchmarkFixture,
  summarizeBenchmark,
  measureOfflineBenchmark,
} from "../tools/quality/benchmark-offline.mjs";
test("benchmark fixture is exact budget, deterministic and bounded", () => {
  let bytes = 0;
  for (let i = 0; i < benchmarkPolicy.files; i++)
    bytes += Buffer.byteLength(benchmarkFixture(i));
  assert.equal(bytes, benchmarkPolicy.bytes);
  assert.equal(benchmarkFixture(0), benchmarkFixture(0));
  assert.notEqual(benchmarkFixture(0), benchmarkFixture(1));
  for (const n of [-1, 100, 1.1]) assert.throws(() => benchmarkFixture(n));
});
test("benchmark statistics never mark an over-budget observation as passing", () => {
  const r = summarizeBenchmark([4999, 5001, 3000]);
  assert.equal(r.targetMet, false);
  assert.equal(r.medianMs, 4999);
  assert.equal(r.maxMs, 5001);
  assert.equal(summarizeBenchmark([5000]).targetMet, true);
  assert.throws(() => summarizeBenchmark([]));
  assert.throws(() => summarizeBenchmark([NaN]));
});
test("real offline benchmark at 5 MiB and 100 files", async (t) => {
  const r = await measureOfflineBenchmark(1);
  assert.equal(r.files, 100);
  assert.equal(r.bytes, 5 * 1024 * 1024);
  assert.equal(r.statements, 2000);
  assert.match(r.resultSha256, /^[a-f0-9]{64}$/);
  t.diagnostic("PERSISTIVO_BENCHMARK " + JSON.stringify(r));
});
