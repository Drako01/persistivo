import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseNativeRevisions } from "../dist/packages/core/src/native-revisions.js";
import { normalizeLiquibaseLedger } from "../dist/packages/core/src/liquibase-ledger.js";
import {
  generateNativeManifest,
  nativeLedgerReview,
} from "../dist/packages/adapters/src/native-framework-analysis.js";
import { analyzeFramework } from "../dist/packages/adapters/src/framework-analysis.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const rev = (revision, down_revision = null, depends_on = []) => ({
  revision,
  down_revision,
  depends_on,
  path: revision + ".sql",
});
const spec = (framework, revisions) => ({
  schemaVersion: 1,
  kind: "native-revision-selection",
  framework,
  version: "16.16",
  revisions,
});
test("Alembic native revision projection topologically orders branches and merges", () => {
  const rows = [
    rev("merge", ["right", "left"]),
    rev("right", "base"),
    rev("base"),
    rev("left", "base"),
  ];
  const r = parseNativeRevisions(spec("alembic", rows));
  assert.deepEqual(
    r.entries.map((e) => e.id),
    ["base", "left", "right", "merge"],
  );
  assert.deepEqual(r.entries[3].dependsOn, ["left", "right"]);
  assert.deepEqual(
    parseNativeRevisions(spec("alembic", [...rows].reverse())),
    r,
  );
});
for (const rows of [
  [rev("a", "missing")],
  [rev("a", "a")],
  [rev("a", "b"), rev("b", "a")],
  [rev("a"), rev("A")],
  [rev("a"), rev("b", ["a", "a"])],
  [rev("a"), { ...rev("b"), path: "a.sql" }],
  [{ ...rev("a"), script: "CANARY" }],
])
  test(
    "reject ambiguous or unresolved Alembic revisions " +
      JSON.stringify(rows).slice(0, 70),
    () => assert.throws(() => parseNativeRevisions(spec("alembic", rows))),
  );
test("TypeORM sorts native timestamps and rejects duplicate timestamp or executable code", () => {
  const a = {
      name: "Init1700000000000",
      timestamp: "1700000000000",
      path: "a.sql",
    },
    b = {
      name: "Next1700000000001",
      timestamp: "1700000000001",
      path: "b.sql",
    };
  assert.deepEqual(
    parseNativeRevisions(spec("typeorm", [b, a])).entries.map((e) => e.id),
    [a.name, b.name],
  );
  assert.throws(() =>
    parseNativeRevisions(
      spec("typeorm", [
        a,
        { ...b, timestamp: a.timestamp, name: "Other" + a.timestamp },
      ]),
    ),
  );
  assert.throws(() =>
    parseNativeRevisions(spec("typeorm", [{ ...a, path: "migration.ts" }])),
  );
});
test("native revision draft shares exact manifest analysis and CLI without invoking native tools", async () => {
  const root = await realpath("fixtures"),
    file = "native-alembic-revisions.json";
  const m = await generateNativeManifest(root, file);
  assert.deepEqual(
    m.entries.map((e) => e.id),
    ["base", "left", "right", "merge"],
  );
  assert.equal(m.entries[3].dependsOn.length, 2);
  const cli = await dispatch(["native-manifest", root, file]);
  assert.equal(cli.code, 4);
  assert.deepEqual(JSON.parse(cli.stdout), m);
});
const ledger = (rows) => ({
  schemaVersion: 1,
  kind: "native-ledger-projection",
  framework: "liquibase",
  rows,
});
const row = {
  id: "initial",
  author: "synthetic",
  orderexecuted: 1,
  md5sum: "9:" + "a".repeat(32),
  exectype: "EXECUTED",
};
test("Liquibase native projection preserves order and distinguishes marked/failed from applied", () => {
  const r = normalizeLiquibaseLedger(
    ledger([
      {
        ...row,
        id: "second",
        orderexecuted: 2,
        exectype: "MARK_RAN",
        md5sum: null,
      },
      row,
      { ...row, id: "third", orderexecuted: 3, exectype: "FAILED" },
    ]),
  );
  assert.deepEqual(
    r.entries.map((e) => [e.id, e.state, e.checksumKind]),
    [
      ["synthetic.initial", "applied", "native"],
      ["synthetic.second", "unknown", "unavailable"],
      ["synthetic.third", "failed", "native"],
    ],
  );
});
for (const bad of [
  { exectype: "OTHER" },
  { md5sum: "bad" },
  { author: "a.b" },
  { sql: "CANARY" },
  { orderexecuted: 0 },
])
  test("Liquibase rejects invalid projection " + Object.keys(bad)[0], () =>
    assert.throws(() => normalizeLiquibaseLedger(ledger([{ ...row, ...bad }]))),
  );
test("Liquibase duplicate order and unsupported raw checksum blocked", () => {
  assert.throws(() =>
    normalizeLiquibaseLedger(ledger([row, { ...row, id: "b" }])),
  );
  assert.throws(() =>
    normalizeLiquibaseLedger(ledger([{ ...row, md5sum: "a".repeat(64) }])),
  );
});


test("native Alembic and TypeORM phase drafts bind forward and reverse SQL across all five SQL engines", async () => {
  const { parseNativeRevisionPhases } = await import(
    "../dist/packages/core/src/native-revisions.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-native-revision-phases-")),
  );
  const a = {
    revision: "base",
    down_revision: null,
    depends_on: [],
    path: "a.sql",
    down: "a-down.sql",
  };
  const b = {
    revision: "next",
    down_revision: "base",
    depends_on: [],
    path: "b.sql",
    down: null,
  };
  try {
    for (const file of ["a.sql", "a-down.sql", "b.sql"])
      await writeFile(join(root, file), "SELECT 1;");
    for (const [engine, version] of [
      ["postgresql", "16.16"],
      ["mysql", "8.4.4"],
      ["mariadb", "11.4.5"],
      ["sqlite", "3.49.1"],
      ["sqlserver", "16.0.1000.6"],
    ]) {
      for (const [framework, revisions] of [
        ["alembic", [b, a]],
        [
          "typeorm",
          [
            {
              name: "Next1700000000001",
              timestamp: "1700000000001",
              path: "b.sql",
              down: null,
            },
            {
              name: "Init1700000000000",
              timestamp: "1700000000000",
              path: "a.sql",
              down: "a-down.sql",
            },
          ],
        ],
      ]) {
        const draft = {
          schemaVersion: 1,
          kind: "native-revision-phase-selection",
          framework,
          engine,
          version,
          revisions,
        };
        await writeFile(join(root, "draft.json"), JSON.stringify(draft));
        const preview = JSON.parse(
          (
            await dispatch(["framework-manifest-preview", root, "draft.json"])
          ).stdout,
        );
        assert.equal(preview.outputFile, "framework-phases.json");
        assert.deepEqual(
          preview.manifest.entries.map((e) => e.up),
          ["a.sql", "b.sql"],
        );
        if (framework === "alembic")
          assert.deepEqual(preview.manifest.entries[1].dependsOn, ["base"]);
        assert.equal(
          (
            await dispatch([
              "framework-manifest-publish",
              root,
              "draft.json",
              preview.approvalSha256,
            ])
          ).code,
          0,
        );
        const response = await dispatch([
          "framework-phase-review",
          root,
          "framework-phases.json",
        ]);
        assert.equal(response.stderr, "");
        const report = JSON.parse(response.stdout);
        assert.equal(report.profile.family, engine);
        assert.equal(report.migrations[0].rollback, "declared");
        assert.equal(report.migrations[1].rollback, "unknown");
        assert.equal(report.rollbackVerified, false);
        assert.equal(report.executable, false);
        await rm(join(root, "framework-phases.json"));
      }
    }
    const draft = {
      schemaVersion: 1,
      kind: "native-revision-phase-selection",
      framework: "alembic",
      engine: "sqlserver",
      version: "16.0.1000.6",
      revisions: [a, b],
    };
    for (const revisions of [
      [a, { ...b, down: "a-down.sql" }],
      [a, { ...b, down: "b.py" }],
      [a, { ...b, down_revision: "missing" }],
    ])
      assert.throws(() => parseNativeRevisionPhases({ ...draft, revisions }));
    await writeFile(join(root, "draft.json"), JSON.stringify(draft));
    const preview = JSON.parse(
      (await dispatch(["framework-manifest-preview", root, "draft.json"]))
        .stdout,
    );
    await writeFile(join(root, "a-down.sql"), "SELECT 2;");
    assert.equal(
      (
        await dispatch([
          "framework-manifest-publish",
          root,
          "draft.json",
          preview.approvalSha256,
        ])
      ).code,
      4,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
