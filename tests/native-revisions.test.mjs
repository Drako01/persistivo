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
