import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewRelationalDependencies } from "../dist/packages/core/src/relational-risk.js";
import { inspectFrameworkDependencies } from "../dist/packages/core/src/framework-dependencies.js";
import { dependencyView } from "../dist/packages/ui/src/dependency-view.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";

test("unknown and duplicate migration ordinals prevent a static order", () => {
  const unknown = reviewRelationalDependencies([], [1, 2], [2]);
  assert.deepEqual(unknown.nodes, [1, 2]);
  assert.deepEqual(unknown.unknownOrdinals, [2]);
  assert.equal(unknown.order, null);
  const duplicate = reviewRelationalDependencies([], [1, 1, 2]);
  assert.deepEqual(duplicate.duplicateOrdinals, [1]);
  assert.equal(duplicate.order, null);
  assert.deepEqual(reviewRelationalDependencies([], [1, 2]).order, [1, 2]);
  assert.equal(
    dependencyView({ dependencies: unknown }).nodes.length,
    2,
  );
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const view = projectProductResult(locale, "engineProject", {
      dependencies: unknown,
    });
    assert.ok(view.tables.some((t) => t.rows.some((r) => r.includes(2))));
  }
});

test("framework order includes isolated nodes and rejects cycles and missing edges", () => {
  const entry = (id, dependsOn) => ({ id, dependsOn });
  const result = inspectFrameworkDependencies([
    entry("child", ["parent"]),
    entry("parent", []),
    entry("isolated", []),
  ]);
  assert.deepEqual(result.nodes, [1, 2, 3]);
  assert.deepEqual(result.order, [2, 3, 1]);
  assert.equal(result.executable, false);
  assert.deepEqual(result.outOfOrder, [1]);
  assert.equal(
    inspectFrameworkDependencies([entry("a", ["a"])]).order,
    null,
  );
  assert.equal(
    inspectFrameworkDependencies([entry("a", ["unknown"])]).order,
    null,
  );
});
