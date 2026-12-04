import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  canonicalProjection,
  compileProjection,
} from "../dist/packages/core/src/integrity-projection.js";
import {
  projectionMetric,
  serverCheckMetric,
} from "../dist/packages/adapters/src/integrity-projection.js";

const fields = [
  { name: "tenant", type: "integer" },
  { name: "id", type: "integer" },
  { name: "amount", type: "integer" },
  { name: "reference", type: "text" },
];
const quote = (name) => '"' + name + '"';
const make = (expectedSha256 = "0".repeat(64), engine = "sqlite") =>
  compileProjection(
    engine,
    "orders",
    ["tenant", "id"],
    fields,
    expectedSha256,
    quote,
  );
const token = (tag, value) => tag + Buffer.from(value).toString("hex");
const baseline = [
  [token("I", "1"), token("I", "2"), token("I", "9007199254740993"), "N"],
  [token("I", "2"), token("I", "2"), token("I", "1"), token("T", "")],
];
const expected = (scope, rows) =>
  createHash("sha256")
    .update(canonicalProjection(scope, rows).canonical)
    .digest("hex");

test("projection hashes retain exact values, key identity, NULL and binary text", () => {
  const scope = make().projection;
  const bound = make(expected(scope, baseline)).projection;
  assert.equal(projectionMetric(bound, baseline), 0);
  assert.equal(projectionMetric(bound, [...baseline].reverse()), 0);
  assert.equal(projectionMetric(bound, baseline.slice(1)), 1);
  assert.equal(projectionMetric(bound, [baseline[0], baseline[0]]), 1);
  assert.equal(
    projectionMetric(bound, [[...baseline[0].slice(0, 3), "T"], baseline[1]]),
    1,
  );
  assert.equal(
    projectionMetric(bound, [
      [...baseline[0].slice(0, 2), token("I", "9007199254740992"), "N"],
      baseline[1],
    ]),
    1,
  );
  assert.equal(projectionMetric(bound, [["N", ...baseline[0].slice(1)]]), 1);
  assert.equal(projectionMetric(bound, [["X", ...baseline[0].slice(1)]]), null);
  assert.equal(projectionMetric(bound, [baseline[0].slice(1)]), null);
  assert.equal(projectionMetric(bound, Array(1025).fill(baseline[0])), null);
  assert.equal(
    serverCheckMetric(
      { projection: bound },
      baseline.map((r) => r.join("\t")).join("\n") + "\n",
    ),
    0,
  );
  assert.equal(serverCheckMetric({ projection: bound }, "X"), null);
});

test("native SQLite projection preserves 64-bit integer without JS number conversion", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      "CREATE TABLE orders(tenant INTEGER,id INTEGER,amount INTEGER,reference TEXT) STRICT; INSERT INTO orders VALUES(1,2,9007199254740993,NULL),(2,2,1,'')",
    );
    const scope = make().projection;
    const compiled = make(expected(scope, baseline));
    const rows = () => db.prepare(compiled.sql).all().map(Object.values);
    assert.equal(projectionMetric(compiled.projection, rows()), 0);
    db.exec("UPDATE orders SET amount=9007199254740992 WHERE tenant=1");
    assert.equal(projectionMetric(compiled.projection, rows()), 1);
  } finally {
    db.close();
  }
});

test("projection rejects untrusted identifiers, duplicate keys and unsupported precision", () => {
  for (const [keys, selection] of [
    [[], fields],
    [["unknown"], fields],
    [["id", "id"], fields],
    [["id"], [...fields, fields[0]]],
    [["id"], [{ name: "id;DROP", type: "integer" }]],
    [["id"], [{ name: "id", type: "float" }]],
    [["id"], [{ name: "id", type: "decimal-2" }]],
  ])
    assert.throws(() =>
      compileProjection(
        "sqlite",
        "orders",
        keys,
        selection,
        "0".repeat(64),
        quote,
      ),
    );
  for (const engine of ["mysql", "mariadb", "postgresql"]) {
    const compiled = make("0".repeat(64), engine);
    assert.match(compiled.sql, /information_schema\.columns/);
    assert.match(compiled.sql, /LIMIT 1025/);
  }
});
