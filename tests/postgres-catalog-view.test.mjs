import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCatalog } from "../dist/packages/core/src/catalog.js";
import { projectPostgresCatalog } from "../dist/packages/adapters/src/postgres-catalog-view.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
test("PostgreSQL catalog view preserves verified dependency edges and hides identifiers", () => {
  const snapshot = normalizeCatalog({
    version: "16.16",
    scope: ["secret_schema"],
    tables: [
      {
        namespace: "secret_schema",
        name: "secret_parent",
        columns: [
          {
            name: "id",
            ordinal: 1,
            type: "integer",
            nullable: false,
            defaultPresent: false,
          },
        ],
        constraints: [
          {
            name: "secret_pk",
            kind: "primary",
            columns: ["id"],
            validated: true,
          },
        ],
        indexes: [],
      },
      {
        namespace: "secret_schema",
        name: "secret_child",
        columns: [
          {
            name: "id",
            ordinal: 1,
            type: "integer",
            nullable: false,
            defaultPresent: false,
          },
        ],
        constraints: [
          {
            name: "secret_fk",
            kind: "foreign",
            columns: ["id"],
            validated: true,
            references: {
              namespace: "secret_schema",
              table: "secret_parent",
              columns: ["id"],
            },
          },
        ],
        indexes: [],
      },
    ],
  });
  const projected = projectPostgresCatalog(snapshot);
  assert.equal(projected.objects.length, 2);
  assert.equal(projected.objects.flatMap((o) => o.dependencies).length, 1);
  assert.equal(projected.release, "INCONCLUSIVE");
  const ui = projectProductResult("en", "catalog", projected);
  assert.equal(ui.graph.edges.length, 1);
  assert.ok(!JSON.stringify(ui).includes("secret_"));
  assert.ok(ui.tables.some((t) => t.title === "Catalog components"));
});

test("drift presentation never labels uncertain absence a confirmed removal", () => {
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const report = projectProductResult(locale, "relationalDrift", {
      changes: [
        {
          key: "a".repeat(64),
          kind: "unknown",
          difference: "only-before",
          certainty: "unknown",
        },
      ],
      release: "INCONCLUSIVE",
    });
    const row = report.tables.find((t) => t.rows[0]?.[0] === "a".repeat(64))
      .rows[0];
    assert.notEqual(row[1], "removed");
    assert.notEqual(row[1], "—");
  }
});
