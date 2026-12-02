import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readFile,
  realpath,
  mkdtemp,
  cp,
  writeFile,
  rm,
  symlink,
  mkdir,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import {
  frameworks,
  parseFrameworkManifest,
  parseFrameworkLedger,
  sqlPath,
  frameworkPath,
} from "../dist/packages/core/src/framework-manifest.js";
import { inspectFrameworkDependencies } from "../dist/packages/core/src/framework-dependencies.js";
import { compareFrameworkLedger } from "../dist/packages/core/src/framework-ledger.js";
import {
  analyzeFramework,
  frameworkLedgerReview,
} from "../dist/packages/adapters/src/framework-analysis.js";
const root = await realpath("fixtures"),
  hash = (x) => createHash("sha256").update(x).digest("hex");
const manifest = async (f) =>
  JSON.parse(await readFile(join(root, "framework-" + f + ".json"), "utf8"));
const ledger = async () =>
  JSON.parse(await readFile(join(root, "framework-ledger.json"), "utf8"));
for (const framework of frameworks)
  test(
    "analyze explicit " + framework + " SQL fixture with exact hashes",
    async () => {
      const filename = "framework-" + framework + ".json",
        input = await manifest(framework),
        r = await analyzeFramework(root, filename);
      assert.equal(r.framework, framework);
      assert.equal(r.files.length, 2);
      assert.equal(r.analysis.statements, 4);
      assert.equal(r.dependencies.edges.length, 1);
      assert.equal(r.dependencies.blocked.length, 0);
      assert.equal(r.executable, false);
      assert.equal(r.verdict, "INCONCLUSIVE");
      assert.deepEqual(r, await analyzeFramework(root, filename));
      for (const e of input.entries)
        assert.equal(hash(await readFile(join(root, e.path))), e.sha256);
      assert.doesNotMatch(
        JSON.stringify(r),
        /frameworks\/|CREATE TABLE|synthetic|migration\.sql/,
      );
    },
  );
for (const p of [
  "../x.sql",
  "a/../x.sql",
  "a//x.sql",
  "/tmp/x.sql",
  "C:/x.sql",
  "a\\x.sql",
  "a/CON.sql",
  "a/NUL/x.sql",
  "x.py",
  "x.sql.exe",
  "a/.hidden.sql",
  "a./x.sql",
  "a/b/c/d/e/f/g.sql",
])
  test("reject unsafe SQL path " + p, () => assert.throws(() => sqlPath(p)));
test("native script forms are unsupported rather than executed", () => {
  assert.equal(frameworkPath("flyway", "R__repeat.sql"), null);
  assert.equal(frameworkPath("go-migrate", "001_initial.down.sql"), null);
  assert.equal(frameworkPath("prisma", "20260101000000_init/schema.sql"), null);
  assert.throws(() => frameworkPath("typeorm", "migration.ts"));
  assert.throws(() => frameworkPath("alembic", "versions/001.py"));
});
test("manifest rejects unknown fields, duplicate aliases, malformed hashes and limits", async () => {
  const input = await manifest("flyway"),
    e = input.entries[0];
  for (const patch of [
    { engine: "mysql" },
    { framework: "unknown" },
    { entries: [] },
    { entries: Array(101).fill(e) },
    { entries: [e, { ...e, id: "INITIAL" }] },
    { entries: [e, { ...e, id: "other" }] },
    { entries: [{ ...e, sha256: "bad" }] },
    { entries: [{ ...e, dependsOn: ["a", "a"] }] },
    { entries: [{ ...e, script: "CANARY" }] },
    { password: "CANARY" },
  ])
    assert.throws(() => parseFrameworkManifest({ ...input, ...patch }));
});
test("dependency graph distinguishes cycles, missing references, forward order and descendants", () => {
  const entry = (id, dependsOn) => ({
    id,
    dependsOn,
    path: id + ".sql",
    sha256: "a".repeat(64),
  });
  const r = inspectFrameworkDependencies([
    entry("a", ["b"]),
    entry("b", ["a"]),
    entry("c", ["b"]),
    entry("d", ["absent"]),
    entry("e", ["d"]),
    entry("f", []),
    entry("g", ["g"]),
  ]);
  assert.deepEqual(r.cycles, [1, 2, 7]);
  assert.deepEqual(r.missing, [4]);
  assert.deepEqual(r.outOfOrder, [1, 7]);
  assert.deepEqual(r.blocked, [1, 2, 3, 4, 5, 7]);
});
test("ledger comparison distinguishes exact hashes from native checksums", async () => {
  const r = await frameworkLedgerReview(
    root,
    "framework-flyway.json",
    "framework-ledger.json",
  );
  assert.equal(r.matched, 1);
  assert.equal(r.counts.CHECKSUM_UNCOMPARABLE, 1);
  assert.equal(r.writes, false);
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.doesNotMatch(JSON.stringify(r), /123456789|initial|reference/);
});
test("ledger reports duplicate missing failed unknown reordered and digest drift", async () => {
  const m = parseFrameworkManifest(await manifest("flyway")),
    raw = await ledger();
  const l = parseFrameworkLedger({
    ...raw,
    entries: [
      { ...raw.entries[1], state: "failed" },
      { ...raw.entries[0], checksum: "f".repeat(64), state: "unknown" },
      raw.entries[0],
      { ...raw.entries[0], id: "foreign" },
    ],
  });
  const r = compareFrameworkLedger(m, l);
  for (const key of [
    "DUPLICATE",
    "MISSING_LOCAL",
    "CHECKSUM_CHANGED",
    "CHECKSUM_UNCOMPARABLE",
    "FAILED",
    "UNKNOWN_STATE",
    "REORDERED",
  ])
    assert.equal(r.counts[key], 1);
  assert.equal(
    compareFrameworkLedger(m, parseFrameworkLedger({ ...raw, entries: [] }))
      .counts.NOT_APPLIED,
    2,
  );
  assert.throws(() =>
    compareFrameworkLedger(
      m,
      parseFrameworkLedger({ ...raw, framework: "goose" }),
    ),
  );
});
test("ledger rejects bad native values, non-null unavailable checksums and forged state", async () => {
  const l = await ledger(),
    e = l.entries[0];
  for (const patch of [
    { checksumKind: "native", checksum: "<script>" },
    { checksumKind: "unavailable", checksum: "secret" },
    { state: "success" },
    { sql: "DROP" },
  ])
    assert.throws(() =>
      parseFrameworkLedger({ ...l, entries: [{ ...e, ...patch }] }),
    );
});
test("changed source bytes and missing files block whole review, no output or rewrite", async () => {
  const d = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-framework-")),
  );
  try {
    await cp(root, d, { recursive: true });
    const m = await manifest("flyway"),
      path = join(d, m.entries[0].path);
    const original = await readFile(path, "utf8");
    await writeFile(path, original + "-- changed\n");
    await assert.rejects(
      analyzeFramework(d, "framework-flyway.json"),
      /FRAMEWORK_SOURCE_CHANGED/,
    );
    await rm(path);
    await assert.rejects(analyzeFramework(d, "framework-flyway.json"));
  } finally {
    await rm(d, { recursive: true, force: true });
  }
});
test("symlink or junction parent cannot escape root", async () => {
  const d = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-framework-symlink-")),
  );
  try {
    const m = await manifest("flyway");
    await writeFile(join(d, "manifest.json"), JSON.stringify(m));
    await symlink(
      join(root, "frameworks"),
      join(d, "frameworks"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await assert.rejects(
      analyzeFramework(d, "manifest.json"),
      /UNSAFE_FRAMEWORK_PATH/,
    );
  } finally {
    await rm(d, { recursive: true, force: true });
  }
});
