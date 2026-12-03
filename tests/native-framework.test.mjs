import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, writeFile, rm, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  nativeVersion,
  parseNativeSelection,
  normalizeNativeLedger,
  compareMigrationVersions,
} from "../dist/packages/core/src/native-framework.js";
import { parseFrameworkManifest } from "../dist/packages/core/src/framework-manifest.js";
import {
  generateNativeManifest,
  nativeLedgerReview,
  nativeVersionReview,
} from "../dist/packages/adapters/src/native-framework-analysis.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const selection = (framework, paths) => ({
  schemaVersion: 1,
  kind: "native-framework-selection",
  framework,
  version: "16.16",
  paths,
});
for (const [framework, path, id] of [
  ["flyway", "V001_02_0__x.sql", "1.2"],
  ["flyway", "V10__x.sql", "10"],
  ["prisma", "20261130000000_x/migration.sql", "20261130000000"],
  ["go-migrate", "000000000000000123_x.up.sql", "123"],
])
  test("native version " + path, () =>
    assert.equal(nativeVersion(framework, path), id),
  );
test("numeric sorting and normalized duplicate rejection", () => {
  assert.deepEqual(
    parseNativeSelection(
      selection("flyway", ["V10__b.sql", "V2__a.sql"]),
    ).entries.map((e) => e.id),
    ["2", "10"],
  );
  assert.throws(
    () =>
      parseNativeSelection(selection("flyway", ["V1__a.sql", "V01_0__b.sql"])),
    /AMBIGUOUS/,
  );
});
for (const [f, p] of [
  ["goose", "1_x.sql"],
  ["flyway", "R__x.sql"],
  ["prisma", "../migration.sql"],
  ["go-migrate", "1_x.down.sql"],
  ["typeorm", "1_x.ts"],
])
  test("native unsupported " + f + " " + p, () =>
    assert.throws(() => parseNativeSelection(selection(f, [p]))),
  );
const ledger = (framework, rows) => ({
  schemaVersion: 1,
  kind: "native-ledger-projection",
  framework,
  rows,
});
test("Flyway rank ordering and negative native checksum", () => {
  const l = normalizeNativeLedger(
    ledger("flyway", [
      { installed_rank: 2, version: "2", checksum: null, success: false },
      { installed_rank: 1, version: "01.0", checksum: -5, success: true },
    ]),
  );
  assert.deepEqual(
    l.entries.map((e) => [e.id, e.checksum, e.state]),
    [
      ["1", "-5", "applied"],
      ["2", null, "failed"],
    ],
  );
});
test("Flyway rejects ambiguous order and extra sensitive fields", () => {
  const row = { installed_rank: 1, version: "1", checksum: 1, success: true };
  assert.throws(() => normalizeNativeLedger(ledger("flyway", [row, row])));
  assert.throws(() =>
    normalizeNativeLedger(ledger("flyway", [{ ...row, password: "CANARY" }])),
  );
});
test("Prisma native checksums remain incomparable and unfinished unknown", () => {
  const row = {
    migration_name: "20261130000000_init",
    checksum: "a".repeat(64),
    finished: false,
    rolled_back: false,
  };
  const l = normalizeNativeLedger(ledger("prisma", [row]));
  assert.equal(l.entries[0].state, "unknown");
  assert.equal(l.entries[0].checksumKind, "native");
  assert.throws(() =>
    normalizeNativeLedger(
      ledger("prisma", [{ ...row, finished: true, rolled_back: true }]),
    ),
  );
  assert.throws(() => normalizeNativeLedger(ledger("go-migrate", [])));
});
test("generated manifest round trips into existing analysis and CLI; no automatic writes", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-native-")),
  );
  try {
    const save = (f, v) => writeFile(join(root, f), JSON.stringify(v));
    await writeFile(join(root, "V2__a.sql"), "CREATE TABLE a (id integer);");
    await writeFile(join(root, "V10__b.sql"), "CREATE TABLE b (id integer);");
    await save("select.json", selection("flyway", ["V10__b.sql", "V2__a.sql"]));
    const m = await generateNativeManifest(root, "select.json");
    assert.deepEqual(
      m.entries.map((e) => e.id),
      ["2", "10"],
    );
    const cli = await dispatch(["native-manifest", root, "select.json"]);
    assert.equal(cli.code, 4);
    assert.deepEqual(JSON.parse(cli.stdout), m);
    await save("before.json", m);
    await save("after.json", { ...m, entries: [...m.entries].reverse() });
    const d = await nativeVersionReview(root, "before.json", "after.json");
    assert.equal(d.changes[0].reordered, true);
    assert.equal(d.executable, false);
    await save(
      "ledger.json",
      ledger("flyway", [
        { installed_rank: 1, version: "2", checksum: 42, success: true },
      ]),
    );
    const l = await nativeLedgerReview(root, "before.json", "ledger.json");
    assert.equal(l.counts.CHECKSUM_UNCOMPARABLE, 1);
    assert.equal(l.counts.NOT_LISTED, 1);
    assert.equal(l.counts.NOT_APPLIED, 0);
    assert.doesNotMatch(JSON.stringify(l), /V2__a|CREATE TABLE/);
    await writeFile(join(root, "V2__a.sql"), "SELECT 1;");
    await assert.rejects(
      nativeVersionReview(root, "before.json", "after.json"),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("comparison distinguishes bytes, path, dependency and removal", () => {
  const base = {
    schemaVersion: 1,
    kind: "framework-sql-export",
    framework: "flyway",
    engine: "postgresql",
    version: "16.16",
  };
  const a = {
      id: "1",
      path: "V1__a.sql",
      sha256: "a".repeat(64),
      dependsOn: [],
    },
    b = { id: "2", path: "V2__b.sql", sha256: "b".repeat(64), dependsOn: [] };
  const r = compareMigrationVersions(
    parseFrameworkManifest({ ...base, entries: [a, b] }),
    parseFrameworkManifest({
      ...base,
      entries: [
        { ...a, path: "V1__x.sql", sha256: "c".repeat(64), dependsOn: ["2"] },
      ],
    }),
  );
  assert.equal(r.changes[0].change, "BYTES_CHANGED");
  assert.equal(r.changes[0].pathChanged, true);
  assert.equal(r.changes[0].dependenciesChanged, true);
  assert.equal(r.changes[1].change, "REMOVED");
});
