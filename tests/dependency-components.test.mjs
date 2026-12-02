import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeCatalog } from "../dist/packages/core/src/catalog.js";
import { catalogDependencies } from "../dist/packages/core/src/dependencies.js";
const table = (name, targets = []) => ({
  namespace: "public",
  name,
  columns: [
    {
      name: "id",
      ordinal: 1,
      type: "bigint",
      nullable: false,
      defaultPresent: false,
    },
  ],
  constraints: [
    { name: "pk", kind: "primary", columns: ["id"], validated: true },
    ...targets.map((target, i) => ({
      name: "fk" + i,
      kind: "foreign",
      columns: ["id"],
      validated: true,
      references: { namespace: "public", table: target, columns: ["id"] },
    })),
  ],
  indexes: [],
});
const graph = (tables) =>
  catalogDependencies(
    normalizeCatalog({ version: "16", scope: ["public"], tables }),
  );
test("cycle members and downstream blocked objects are distinguished", () => {
  const g = graph([
    table("a", ["b"]),
    table("b", ["a"]),
    table("c", ["b"]),
    table("d", ["c"]),
    table("e"),
  ]);
  assert.deepEqual(g.cycles, [
    [
      ["public", "a"],
      ["public", "b"],
    ],
  ]);
  assert.deepEqual(g.cycleDependents, [
    ["public", "c"],
    ["public", "d"],
  ]);
  assert.equal(g.cycleOrBlocked.length, 4);
  assert.equal(g.executable, false);
});
test("self-reference is a cycle in graph model not proof of invalid SQL", () => {
  const g = graph([table("a", ["a"])]);
  assert.deepEqual(g.cycles, [[["public", "a"]]]);
  assert.deepEqual(g.cycleDependents, []);
});
test("unresolved references propagate to dependent objects", () => {
  const g = graph([
    table("a", ["missing"]),
    table("b", ["a"]),
    table("c", ["b"]),
    table("d"),
  ]);
  assert.equal(g.unresolved, 1);
  assert.deepEqual(g.unresolvedDependents, [
    ["public", "a"],
    ["public", "b"],
    ["public", "c"],
  ]);
});
test("independent components and acyclic chains", () => {
  const g = graph([
    table("a", ["b"]),
    table("b", ["a"]),
    table("x", ["y"]),
    table("y", ["x"]),
    table("z"),
  ]);
  assert.equal(g.cycles.length, 2);
  assert.deepEqual(g.cycleDependents, []);
  assert.deepEqual(graph([table("a", ["b"]), table("b")]).cycles, []);
});
test("iterative graph traversal handles a deep bounded chain", () => {
  const tables = Array.from({ length: 1000 }, (_, i) =>
    table(
      "t" + String(i).padStart(4, "0"),
      i === 999 ? [] : ["t" + String(i + 1).padStart(4, "0")],
    ),
  );
  const g = graph(tables);
  assert.equal(g.nodes.length, 1000);
  assert.deepEqual(g.cycles, []);
  assert.equal(g.unresolved, 0);
});
