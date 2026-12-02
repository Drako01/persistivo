import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeCatalog } from "../dist/packages/core/src/catalog.js";
import { compareSchemas } from "../dist/packages/core/src/schema-diff.js";
const input = () => ({
  version: "16",
  scope: ["public"],
  tables: [
    {
      namespace: "public",
      name: "t",
      columns: [
        {
          name: "id",
          ordinal: 1,
          type: "bigint",
          nullable: false,
          defaultPresent: false,
          identity: "always",
          generated: false,
          collation: { namespace: "pg_catalog", name: "C" },
        },
      ],
      constraints: [
        {
          name: "fk",
          kind: "foreign",
          columns: ["id"],
          validated: true,
          references: {
            namespace: "public",
            table: "p",
            columns: ["id"],
            onDelete: "cascade",
            onUpdate: "restrict",
            match: "simple",
          },
        },
      ],
      indexes: [
        {
          name: "i",
          columns: ["id"],
          unique: false,
          valid: true,
          method: "btree",
          order: ["asc"],
        },
      ],
    },
  ],
});
test("extended metadata is deterministic and remains partial", () => {
  const s = normalizeCatalog(input());
  assert.equal(s.tables[0].columns[0].identity, "always");
  assert.equal(s.tables[0].constraints[0].references.onDelete, "cascade");
  assert.equal(s.tables[0].indexes[0].method, "btree");
  assert.equal(s.completeness, "partial");
});
test("reports changes in identity, collation, referential actions and index order", () => {
  const a = input(),
    b = input();
  b.tables[0].columns[0].identity = "by-default";
  b.tables[0].columns[0].collation.name = "POSIX";
  b.tables[0].constraints[0].references.onDelete = "restrict";
  b.tables[0].indexes[0].order = ["desc"];
  const d = compareSchemas(normalizeCatalog(a), normalizeCatalog(b));
  assert.equal(d.verdict, "INCONCLUSIVE");
  assert.equal(d.differences.length, 3);
  assert.ok(d.differences.every((x) => x.certainty === "declared-only"));
});
test("missing optional metadata is unknown rather than verified drift", () => {
  const a = input(),
    b = input();
  delete b.tables[0].columns[0].identity;
  delete b.tables[0].constraints[0].references.onDelete;
  delete b.tables[0].indexes[0].order;
  const d = compareSchemas(normalizeCatalog(a), normalizeCatalog(b));
  assert.equal(d.differences.length, 3);
  assert.ok(d.differences.every((x) => x.certainty === "unknown"));
});
for (const change of [
  (x) => (x.tables[0].columns[0].identity = "arbitrary"),
  (x) => (x.tables[0].columns[0].generated = "true"),
  (x) => (x.tables[0].columns[0].collation.expression = "secret"),
  (x) => (x.tables[0].constraints[0].references.onDelete = "execute"),
  (x) => (x.tables[0].constraints[0].references.match = "partial"),
  (x) => (x.tables[0].indexes[0].method = "unknown"),
  (x) => (x.tables[0].indexes[0].order = ["asc", "desc"]),
])
  test("invalid extended metadata is rejected", () => {
    const x = input();
    change(x);
    assert.throws(() => normalizeCatalog(x));
  });
