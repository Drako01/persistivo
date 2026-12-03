import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compareTypeShapes,
  describeTypeShape,
  parseTypeShape,
} from "../dist/packages/core/src/type-transition.js";

const transition = (engine, before, after) =>
  compareTypeShapes(
    describeTypeShape(engine, before),
    describeTypeShape(engine, after),
  );

test("PostgreSQL integer and character domain narrowing is explicit", () => {
  assert.equal(transition("postgresql", "bigint", "integer"), "narrowing");
  assert.equal(transition("postgresql", "integer", "bigint"), "widening");
  assert.equal(transition("postgresql", "int", "integer"), "equivalent");
  assert.equal(
    transition("postgresql", "varchar(80)", "varchar(10)"),
    "narrowing",
  );
  assert.equal(
    transition("postgresql", "char(10)", "varchar(10)"),
    "conversion-unknown",
  );
  assert.equal(
    transition("postgresql", "integer", "custom_type"),
    "conversion-unknown",
  );
});

test("numeric capacity compares both integer digits and fractional precision", () => {
  for (const engine of ["postgresql", "mysql", "mariadb"]) {
    assert.equal(
      transition(engine, "numeric(10,2)", "decimal(8,2)"),
      "narrowing",
    );
    assert.equal(
      transition(engine, "numeric(10,2)", "decimal(12,3)"),
      "widening",
    );
    assert.equal(transition(engine, "numeric(10,2)", "decimal(10,4)"), "mixed");
    assert.equal(
      transition(engine, "numeric(10,2)", "numeric(10,2)"),
      "equivalent",
    );
  }
});

test("unsigned ranges and unknown SQLite affinity remain conservative", () => {
  for (const engine of ["mysql", "mariadb"]) {
    assert.equal(transition(engine, "int unsigned", "bigint"), "widening");
    assert.equal(transition(engine, "int", "int unsigned"), "mixed");
    assert.equal(transition(engine, "bigint unsigned", "bigint"), "mixed");
  }
  assert.equal(
    transition("sqlite", "varchar(100)", "varchar(10)"),
    "conversion-unknown",
  );
  assert.equal(describeTypeShape("postgresql", "int unsigned"), null);
  assert.deepEqual(describeTypeShape("postgresql", "numeric(2,3)"), {
    kind: "decimal",
    precision: 2,
    scale: 3,
  });
  assert.throws(() =>
    parseTypeShape({ kind: "integer", bits: 7, unsigned: false }),
  );
  assert.throws(() =>
    parseTypeShape({ kind: "decimal", precision: 1, scale: 2 }),
  );
  assert.throws(() =>
    parseTypeShape({ kind: "character", length: 1, fixed: "yes" }),
  );
  assert.throws(() => parseTypeShape({ kind: "custom", value: "CANARY" }));
});

test("type declarations are case-insensitive and respect dialect scale limits", () => {
  assert.equal(transition("postgresql", "BIGINT", "INTEGER"), "narrowing");
  assert.equal(describeTypeShape("mysql", "decimal(65,31)"), null);
  assert.equal(describeTypeShape("mariadb", "decimal(65,39)"), null);
  assert.deepEqual(describeTypeShape("mariadb", "DECIMAL(65,38)"), {
    kind: "decimal",
    precision: 65,
    scale: 38,
  });
});

test("PostgreSQL numeric scales outside precision remain distinct from server dialect limits", () => {
  assert.equal(
    transition("postgresql", "numeric(2,-3)", "numeric(5,0)"),
    "widening",
  );
  assert.equal(
    transition("postgresql", "numeric(5,0)", "numeric(2,-3)"),
    "narrowing",
  );
  assert.equal(
    transition("postgresql", "numeric(2,3)", "numeric(2,4)"),
    "mixed",
  );
  assert.equal(describeTypeShape("postgresql", "numeric(2,-1001)"), null);
  assert.equal(describeTypeShape("postgresql", "numeric(2,1001)"), null);
  for (const family of ["mysql", "mariadb"]) {
    assert.equal(describeTypeShape(family, "numeric(2,-1)"), null);
    assert.equal(describeTypeShape(family, "numeric(2,3)"), null);
    assert.equal(describeTypeShape(family, "char(256)"), null);
    assert.equal(describeTypeShape(family, "varchar(65536)"), null);
    assert.throws(() =>
      parseTypeShape({ kind: "decimal", precision: 66, scale: 0 }, family),
    );
    assert.throws(() =>
      parseTypeShape({ kind: "character", length: 256, fixed: true }, family),
    );
  }
  assert.throws(() =>
    parseTypeShape({ kind: "decimal", precision: 65, scale: 31 }, "mysql"),
  );
  assert.deepEqual(
    parseTypeShape({ kind: "decimal", precision: 65, scale: 38 }, "mariadb"),
    {
      kind: "decimal",
      precision: 65,
      scale: 38,
    },
  );
});
