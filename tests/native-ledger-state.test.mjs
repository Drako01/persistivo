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
