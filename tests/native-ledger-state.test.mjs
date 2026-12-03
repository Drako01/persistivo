import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFrameworkManifest } from "../dist/packages/core/src/framework-manifest.js";
import { reviewNativeState } from "../dist/packages/core/src/native-ledger-state.js";
const m = (framework, entries) =>
  parseFrameworkManifest({
    schemaVersion: 1,
    kind: "framework-sql-export",
    framework,
    engine: "postgresql",
    version: "16.16",
    entries: entries.map(([id, path]) => ({
      id,
      path,
      sha256: "a".repeat(64),
      dependsOn: [],
    })),
  });
const s = (framework, state) => ({
  schemaVersion: 1,
  kind: "native-state-projection",
  framework,
  state,
});
test("golang-migrate dirty version only; no inferred prior history", () => {
  const manifest = m("go-migrate", [
    ["1", "1_a.up.sql"],
    ["2", "2_b.up.sql"],
  ]);
  const r = reviewNativeState(
    manifest,
    s("go-migrate", { version: "0002", dirty: true }),
  );
  assert.equal(r.currentOrdinal, 2);
  assert.equal(r.dirty, true);
  assert.equal(r.completeHistory, false);
  assert.equal(
    reviewNativeState(manifest, s("go-migrate", { version: "3", dirty: false }))
      .matchedCurrent,
    false,
  );
  assert.throws(() =>
    reviewNativeState(
      manifest,
      s("go-migrate", { version: "2", dirty: "false" }),
    ),
  );
});
test("Alembic multiple heads are current state only and unknown heads stay unknown", () => {
  const manifest = m("alembic", [
    ["abc", "a.sql"],
    ["def", "b.sql"],
  ]);
  const r = reviewNativeState(
    manifest,
    s("alembic", { heads: ["def", "unknown"] }),
  );
  assert.deepEqual(r.matchedHeads, [2]);
  assert.equal(r.unknownHeads, 1);
  assert.equal(r.completeHistory, false);
  assert.doesNotMatch(JSON.stringify(r), /unknown"/);
  assert.throws(() =>
    reviewNativeState(manifest, s("alembic", { heads: ["abc", "abc"] })),
  );
});
test("TypeORM metadata history preserves rank, no invented checksum", () => {
  const manifest = m("typeorm", [
    ["Init1700000000000", "a.sql"],
    ["Next1700000000001", "b.sql"],
  ]);
  const row = { id: 1, timestamp: "1700000000000", name: "Init1700000000000" };
  const r = reviewNativeState(manifest, s("typeorm", { rows: [row] }));
  assert.equal(r.counts.CHECKSUM_UNCOMPARABLE, 1);
  assert.equal(r.counts.NOT_APPLIED, 1);
  assert.throws(() =>
    reviewNativeState(manifest, s("typeorm", { rows: [row, row] })),
  );
  assert.throws(() =>
    reviewNativeState(
      manifest,
      s("typeorm", { rows: [{ ...row, timestamp: "1700000000001" }] }),
    ),
  );
  assert.throws(() =>
    reviewNativeState(
      manifest,
      s("typeorm", { rows: [{ ...row, sql: "CANARY" }] }),
    ),
  );
});

test("golang-migrate sentinel is not an applied migration", () => {
  const manifest = m("go-migrate", [["1", "1_a.up.sql"]]);
  const r = reviewNativeState(
    manifest,
    s("go-migrate", { version: "-1", dirty: false }),
  );
  assert.equal(r.uninitialized, true);
  assert.equal(r.currentOrdinal, null);
  assert.equal(r.matchedCurrent, false);
  assert.equal(r.completeHistory, false);
});

test("Goose latest observed state never invents missing history or checksums", () => {
  const manifest = m("goose", [
    ["1", "001_a.sql"],
    ["2", "002_b.sql"],
    ["3", "003_c.sql"],
  ]);
  const rows = [
    { id: 5, version_id: "2", is_applied: false },
    { id: 1, version_id: "0", is_applied: true },
    { id: 3, version_id: "2", is_applied: true },
    { id: 2, version_id: "01", is_applied: true },
    { id: 6, version_id: "9", is_applied: true },
  ];
  const review = (rows) =>
    reviewNativeState(manifest, s("goose", { rows }));
  const r = review(rows);
  assert.equal(r.baselineObserved, true);
  assert.deepEqual(r.appliedOrdinals, [1]);
  assert.deepEqual(r.revertedOrdinals, [2]);
  assert.deepEqual(r.unlistedOrdinals, [3]);
  assert.equal(r.unknownVersions, 1);
  assert.equal(r.completeHistory, false);
  assert.equal(r.executable, false);
  assert.deepEqual(review([...rows].reverse()), r);
  assert.throws(() => review([...rows, rows[0]]));
  assert.throws(() => review([{ ...rows[0], password: "CANARY" }]));
  assert.throws(() =>
    reviewNativeState(
      m("goose", [["2", "001_a.sql"]]),
      s("goose", { rows }),
    ),
  );
});
