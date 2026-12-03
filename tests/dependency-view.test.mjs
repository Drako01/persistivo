import test from "node:test";
import assert from "node:assert/strict";
import {
  dependencyView,
  graphCopy,
} from "../dist/packages/ui/src/dependency-view.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { render } from "../dist/packages/ui/src/panel.js";
test("dependency graph preserves actual references and unresolved status without raw names", () => {
  const a = "a".repeat(64),
    b = "b".repeat(64),
    c = "c".repeat(64);
  const report = {
    snapshot: {
      objects: [
        { key: a, dependencies: [b, c], name: "SECRET_CANARY" },
        { key: b, dependencies: [b] },
      ],
    },
  };
  const graph = dependencyView(report);
  assert.deepEqual(graph.edges, [
    { from: 1, to: 2, status: "resolved" },
    { from: 1, to: null, status: "missing" },
    { from: 2, to: 2, status: "resolved" },
  ]);
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const html = render(
      locale,
      {
        kind: "product",
        result: projectProductResult(locale, "relationalCatalog", report),
      },
      "a".repeat(32),
    );
    assert.ok(html.includes(graphCopy[locale].heading));
    assert.ok(html.includes(graphCopy[locale].missing));
    assert.ok(html.includes('class="dependency-graph"'));
    assert.ok(html.includes('scope="col"'));
    assert.ok(!html.includes("SECRET_CANARY"));
  }
});
test("omitted graph nodes are not misrepresented as missing dependencies", () => {
  const objects = Array.from({ length: 41 }, (_, i) => ({
    key: i.toString(16).padStart(64, "0"),
    dependencies: [],
  }));
  objects[0].dependencies = [objects[40].key];
  const graph = dependencyView({ objects });
  assert.equal(graph.nodes.length, 40);
  assert.equal(graph.truncated, true);
  assert.equal(graph.edges.length, 0);
});
test("framework and dialect dependencies have a single bounded graph contract", () => {
  const graph = dependencyView({
    dependencies: {
      edges: [
        { from: 2, to: 1, status: "resolved" },
        { from: 3, to: null, kind: "missing" },
        { from: 4, to: 5, kind: "forward" },
        { from: "CANARY", to: 1, kind: "resolved" },
      ],
    },
  });
  assert.deepEqual(
    graph.nodes.map((n) => n.id),
    [1, 2, 3, 4, 5],
  );
  assert.equal(graph.edges.length, 3);
  assert.equal(dependencyView({ dependencies: { edges: [] } }), undefined);
  assert.ok(
    dependencyView({
      dependencies: {
        edges: Array.from({ length: 200 }, (_, i) => ({
          from: i + 1,
          to: 1,
          kind: "resolved",
        })),
      },
    }).truncated,
  );
});

test("unvalidated PostgreSQL references remain unresolved in the graph", () => {
  const a = "a".repeat(64);
  const b = "b".repeat(64);
  const graph = dependencyView({
    objects: [
      { key: a, dependencies: [] },
      { key: b, dependencies: [] },
    ],
    dependencyIssues: [
      { from: a, to: b, status: "unvalidated-target" },
      { from: a, to: "c".repeat(64), status: "missing-table" },
    ],
  });
  assert.deepEqual(graph.edges, [
    { from: 1, to: null, status: "ambiguous" },
    { from: 1, to: null, status: "missing" },
  ]);
});
