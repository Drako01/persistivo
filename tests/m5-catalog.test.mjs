import test from "node:test";
import assert from "node:assert/strict";
import {
  relationalObjectObservations,
  postgresObjectObservations,
  boundM5Observations,
} from "../dist/packages/core/src/m5-catalog.js";
const h = (c) => c.repeat(64);
test("stable object identities track a changed component digest without exposing metadata", () => {
  const s = {
    objects: [
      {
        key: h("a"),
        digest: h("b"),
        dependencies: [],
        components: [
          { kind: "column", key: h("c"), digest: h("d"), flags: [] },
        ],
      },
    ],
  };
  const a = relationalObjectObservations(s, "up", "after");
  const b = relationalObjectObservations(
    {
      objects: [
        {
          ...s.objects[0],
          components: [{ ...s.objects[0].components[0], digest: h("e") }],
        },
      ],
    },
    "up",
    "after",
  );
  assert.equal(a[1].identitySha256, b[1].identitySha256);
  assert.notEqual(a[1].value, b[1].value);
  assert.equal(a[0].value, b[0].value);
  assert.notEqual(
    a[0].identitySha256,
    relationalObjectObservations(s, "up", "before")[0].identitySha256,
  );
});
test("PostgreSQL names and defaults are not serialized; bounded observations declare omissions", () => {
  const s = {
    tables: [
      {
        namespace: "CANARY_SCHEMA",
        name: "CANARY_TABLE",
        columns: [{ name: "CANARY_COLUMN", default: "CANARY_SECRET" }],
        constraints: [],
        indexes: [],
      },
    ],
  };
  const a = postgresObjectObservations(s, "up", "after");
  assert.equal(a.length, 2);
  assert.doesNotMatch(JSON.stringify(a), /CANARY/);
  const rows = Array.from({ length: 257 }, (_, i) => ({
    identitySha256: i.toString(16).padStart(64, "0"),
  }));
  assert.equal(boundM5Observations(rows).omitted, 1);
  assert.equal(boundM5Observations(rows).rows.length, 256);
  assert.throws(() => boundM5Observations([rows[0], rows[0]]), /DUPLICATE/);
});
