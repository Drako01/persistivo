import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { mongoObservationExpression } from "../dist/packages/core/src/mongodb-observation.js";
import { compileMongoFixturePlan } from "../dist/packages/core/src/mongodb-plan.js";
const observe = (field, result) =>
  runInNewContext(
    mongoObservationExpression(field),
    { result },
    { timeout: 100 },
  );
const cursor = (firstBatch) => ({ cursor: { id: 0, firstBatch } });
const primary = { name: "_id_", key: { _id: 1 } };
test("index check distinguishes absent, exact and malformed definitions", () => {
  assert.equal(
    observe("@currency-index", cursor([{ name: "_id_", key: { _id: 1 } }])),
    0,
  );
  assert.equal(
    observe(
      "@currency-index",
      cursor([primary, { name: "currency_idx", key: { currency: 1 } }]),
    ),
    1,
  );
  assert.ok(
    Number.isNaN(
      observe(
        "@currency-index",
        cursor([primary, { name: "currency_idx", key: { currency: -1 } }]),
      ),
    ),
  );
  assert.ok(
    Number.isNaN(
      observe(
        "@currency-index",
        cursor([
          primary,
          { name: "currency_idx", key: { currency: 1 }, unique: true },
        ]),
      ),
    ),
  );
  assert.ok(
    Number.isNaN(
      observe("@currency-index", { cursor: { id: 1, firstBatch: [] } }),
    ),
  );
  assert.throws(() =>
    mongoObservationExpression("constructor.constructor('return process')()"),
  );
});
test("validator check requires the expected BSON shape, strictness and required fields", () => {
  const compiled = compileMongoFixturePlan({
    schemaVersion: 1,
    kind: "mongodb-synthetic-plan",
    version: "8.0.0",
    seed: 1,
    rows: 8,
    variant: "safe",
  });
  const make = (validator) =>
    cursor([
      {
        name: "orders",
        type: "collection",
        options: {
          validator,
          validationLevel: "strict",
          validationAction: "error",
        },
      },
    ]);
  assert.equal(
    observe("@currency-validator", make(compiled.setup[0].validator)),
    0,
  );
  const strict = compiled.up.filter((c) => c.collMod).at(-1).validator;
  assert.equal(observe("@currency-validator", make(strict)), 1);
  const wrong = structuredClone(strict);
  wrong.$jsonSchema.required = ["_id", "amount"];
  assert.ok(Number.isNaN(observe("@currency-validator", make(wrong))));
  const invalid = make(strict);
  invalid.cursor.firstBatch[0].options.validationLevel = "off";
  assert.ok(Number.isNaN(observe("@currency-validator", invalid)));
});

test("malformed numeric observations and unexpected fixture metadata cannot be PASS", () => {
  for (const value of [null, undefined, false, "0", -1, 0.5, Infinity, {}]) {
    assert.ok(Number.isNaN(observe("n", { n: value })));
    assert.ok(
      Number.isNaN(
        observe("cursor.firstBatch.0.total", cursor([{ total: value }])),
      ),
    );
  }
  assert.equal(observe("n", { n: 0 }), 0);
  assert.equal(
    observe("cursor.firstBatch.0.total", cursor([{ total: 42 }])),
    42,
  );
  assert.ok(Number.isNaN(observe("@currency-index", cursor([]))));
  assert.ok(
    Number.isNaN(
      observe(
        "@currency-index",
        cursor([primary, { name: "currency_idx", key: { currency: "1" } }]),
      ),
    ),
  );
  assert.ok(
    Number.isNaN(
      observe(
        "@currency-index",
        cursor([
          primary,
          {
            name: "currency_idx",
            key: { currency: 1 },
            collation: { locale: "en" },
          },
        ]),
      ),
    ),
  );
  const plan = compileMongoFixturePlan({
    schemaVersion: 1,
    kind: "mongodb-synthetic-plan",
    version: "8.0.0",
    seed: 1,
    rows: 8,
    variant: "safe",
  });
  const validator = structuredClone(plan.setup[0].validator);
  validator.$jsonSchema.properties.amount.maximum = 10;
  const response = cursor([
    {
      name: "orders",
      type: "collection",
      options: {
        validator,
        validationLevel: "strict",
        validationAction: "error",
      },
    },
  ]);
  assert.ok(Number.isNaN(observe("@currency-validator", response)));
});
