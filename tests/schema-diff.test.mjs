import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeCatalog } from "../dist/packages/core/src/catalog.js";
import { compareSchemas } from "../dist/packages/core/src/schema-diff.js";
import { catalogDependencies } from "../dist/packages/core/src/dependencies.js";
const column = (name = "id") => ({
  name,
  ordinal: 1,
  type: "bigint",
  nullable: false,
  defaultPresent: false,
});
const table = (name) => ({
  namespace: "public",
  name,
  columns: [column()],
  constraints: [
    { name: "pk", kind: "primary", columns: ["id"], validated: true },
  ],
  indexes: [],
});
const snap = (tables, version = "16", scope = ["public"]) =>
  normalizeCatalog({ version, scope, tables });
const fk = (target) => ({
  name: "fk",
  kind: "foreign",
  columns: ["id"],
  validated: true,
  references: { namespace: "public", table: target, columns: ["id"] },
});
test("metadata changes preserve case, absence stays unknown", () => {
  const a = table("T"),
    b = table("T");
  b.columns[0].nullable = true;
  const r = compareSchemas(snap([a, table("old")]), snap([b, table("t")]));
  assert.equal(r.comparable, true);
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.ok(
    r.differences.some(
      (x) => x.kind === "metadata-changed" && x.fields.includes("nullable"),
    ),
  );
  assert.ok(
    r.differences.some(
      (x) => x.kind === "only-before" && x.certainty === "unknown",
    ),
  );
  assert.ok(
    r.differences.some((x) => x.kind === "only-after" && x.identity[1] === "t"),
  );
});
test("scope/version mismatch blocks comparison", () => {
  assert.equal(
    compareSchemas(snap([table("a")]), snap([table("a")], "17")).comparable,
    false,
  );
  assert.equal(
    compareSchemas(snap([]), snap([], "16", ["other"])).comparable,
    false,
  );
});
test("equal partial metadata does not imply PASS", () => {
  const a = snap([table("a")]);
  const r = compareSchemas(a, a);
  assert.deepEqual(r.differences, []);
  assert.equal(r.verdict, "INCONCLUSIVE");
});
test("foreign dependency resolves declared unique target", () => {
  const a = table("a");
  a.constraints.push(fk("b"));
  const r = catalogDependencies(snap([a, table("b")]));
  assert.equal(r.edges[0].status, "resolved");
  assert.deepEqual(r.cycleOrBlocked, []);
  assert.equal(r.executable, false);
});
test("unresolved references and cycles are explicit", () => {
  const a = table("a"),
    b = table("b");
  a.constraints.push(fk("b"));
  b.constraints.push(fk("a"));
  assert.equal(catalogDependencies(snap([a, b])).cycleOrBlocked.length, 2);
  assert.equal(catalogDependencies(snap([a])).edges[0].status, "missing-table");
  const target = table("b");
  target.constraints = [];
  assert.equal(
    catalogDependencies(snap([a, target])).edges[0].status,
    "unvalidated-target",
  );
});

test("different metadata omissions make declared snapshots noncomparable", () => {
  const before = snap([table("a")]);
  const after = {
    ...before,
    omissions: [...before.omissions, "PARTIAL_PRIVILEGES"],
  };
  assert.equal(compareSchemas(before, after).comparable, false);
  assert.deepEqual(compareSchemas(before, after).differences, []);
});

test("PostgreSQL declared numeric scale drift is classified through normalized snapshots", () => {
  const before = table("a");
  before.columns[0].type = "numeric(2,-3)";
  const after = table("a");
  after.columns[0].type = "numeric(5,0)";
  const result = compareSchemas(
    snap([before], "16.16"),
    snap([after], "16.16"),
  );
  assert.equal(result.comparable, true);
  assert.equal(result.differences[0].typeTransition, "widening");
  assert.equal(result.verdict, "INCONCLUSIVE");
  for (const type of [
    "numeric(2,-1001)",
    "varchar(5,-1)",
    "numeric(2,-3); DROP TABLE a",
  ]) {
    const invalid = table("a");
    invalid.columns[0].type = type;
    assert.throws(() => snap([invalid], "16.16"), /INVALID_TYPE/);
  }
});

test("PostgreSQL metadata tracks constraint deferral, default digest and index readiness/null semantics", () => {
  const before = table("a");
  before.columns[0].defaultPresent = true;
  before.columns[0].defaultSha256 = "a".repeat(64);
  before.constraints[0].deferrable = false;
  before.constraints[0].initiallyDeferred = false;
  before.indexes.push({
    name: "ix",
    columns: ["id"],
    unique: true,
    valid: true,
    ready: true,
    live: true,
    nullsNotDistinct: false,
    method: "btree",
    order: ["asc"],
    nullOrder: ["last"],
  });
  const after = structuredClone(before);
  after.columns[0].defaultSha256 = "b".repeat(64);
  after.constraints[0].deferrable = true;
  after.constraints[0].initiallyDeferred = true;
  after.indexes[0].valid = false;
  after.indexes[0].ready = false;
  after.indexes[0].nullsNotDistinct = true;
  after.indexes[0].nullOrder = ["first"];
  const diff = compareSchemas(snap([before]), snap([after]));
  assert.equal(diff.comparable, true);
  assert.deepEqual(
    diff.differences.map((d) => d.fields),
    [
      ["defaultSha256"],
      ["deferrable", "initiallyDeferred"],
      ["valid", "ready", "nullsNotDistinct", "nullOrder"],
    ],
  );
  assert.ok(diff.differences.every((d) => d.certainty === "declared-only"));
  const legacy = structuredClone(before);
  delete legacy.indexes[0].ready;
  assert.equal(
    compareSchemas(snap([legacy]), snap([before])).differences[0].certainty,
    "unknown",
  );
  const invalid = structuredClone(before);
  invalid.constraints[0].initiallyDeferred = true;
  assert.throws(() => snap([invalid]), /INVALID_DEFERRED_CONSTRAINT/);
  invalid.constraints[0].initiallyDeferred = false;
  invalid.indexes[0].nullOrder = [];
  assert.throws(() => snap([invalid]), /INVALID_INDEX_NULL_ORDER/);
});
