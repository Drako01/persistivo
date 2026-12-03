import assert from "node:assert/strict";
import { test } from "node:test";
import { driftReviewPriority } from "../dist/packages/core/src/drift-priority.js";

test("drift priority is conservative and separate from observed effects", () => {
  for (const change of [
    { kind: "removed", certainty: "unknown" },
    { kind: "changed", typeTransition: "narrowing" },
    { kind: "changed", typeTransition: "mixed" },
    { kind: "changed", typeTransition: "conversion-unknown" },
    { kind: "changed", component: "foreign-key" },
    { kind: "metadata-changed", fields: ["nullable"] },
  ])
    assert.equal(driftReviewPriority(change), "high");
  assert.equal(
    driftReviewPriority({ kind: "changed", typeTransition: "widening" }),
    "medium",
  );
  assert.equal(driftReviewPriority({ kind: "added" }), "low");
});

test("PostgreSQL drift binds optional source identity and default digests", async () => {
  const { normalizeCatalog } = await import(
    "../dist/packages/core/src/catalog.js"
  );
  const { compareSchemas } = await import(
    "../dist/packages/core/src/schema-diff.js"
  );
  const input = {
    version: "16.16",
    scope: ["public"],
    sourceSha256: "a".repeat(64),
    tables: [
      {
        namespace: "public",
        name: "t",
        columns: [
          {
            name: "id",
            ordinal: 1,
            type: "integer",
            nullable: false,
            defaultPresent: true,
            defaultSha256: "b".repeat(64),
          },
        ],
        constraints: [],
        indexes: [],
      },
    ],
  };
  const first = normalizeCatalog(input);
  const next = structuredClone(input);
  next.tables[0].columns[0].defaultSha256 = "c".repeat(64);
  const diff = compareSchemas(first, normalizeCatalog(next));
  assert.equal(diff.comparable, true);
  assert.ok(diff.differences.some((d) => d.fields.includes("defaultSha256")));
  next.sourceSha256 = "d".repeat(64);
  assert.equal(compareSchemas(first, normalizeCatalog(next)).comparable, false);
  delete next.sourceSha256;
  assert.equal(compareSchemas(first, normalizeCatalog(next)).comparable, false);
  assert.throws(() =>
    normalizeCatalog({ ...input, sourceSha256: "raw secret" }),
  );
});
