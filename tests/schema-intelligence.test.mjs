import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import { normalizeCatalog } from "../dist/packages/core/src/catalog.js";
import { discover } from "../dist/packages/adapters/src/discovery.js";
import { realpath } from "node:fs/promises";

test("recognizes bounded PostgreSQL DDL with CRLF locations", () => {
  const sql =
    '-- setup\r\nCREATE TABLE "Sales"."Order" (id bigint PRIMARY KEY, amount numeric(12,2) NOT NULL);\r\n DROP TABLE IF EXISTS public.old CASCADE;\nTRUNCATE TABLE public.orders RESTART IDENTITY;';
  const report = summarizeGrammar(sql);
  assert.equal(report.status, "partial");
  assert.deepEqual(
    report.statements.map((s) => s.kind),
    ["create-table", "drop-table", "truncate"],
  );
  assert.deepEqual(
    report.statements.map((s) => [s.line, s.column]),
    [
      [2, 1],
      [3, 2],
      [4, 1],
    ],
  );
  assert.equal(report.executable, false);
  assert.ok(!JSON.stringify(report).includes("Sales"));
});
test("grammar accepts only its declared subset", () => {
  for (const sql of [
    "CREATE TABLE t (id bigint DEFAULT now());",
    "CREATE TABLE t (id bogus);",
    "CREATE TABLE t (id int, ID int);",
    "CREATE TABLE t (id numeric(1,2));",
    "CREATE TABLE t (id int) INHERITS (x);",
    "DROP TABLE t garbage;",
    "UPDATE t SET a=1 WHERE id=2;",
    "CREATE TABLE t (a int,);",
  ]) {
    const r = summarizeGrammar(sql);
    assert.equal(r.status, "unsupported", sql);
    assert.equal(r.executable, false);
  }
});
test("quoted identifiers preserve case and comments never become commands", () => {
  const r = summarizeGrammar(
    '/* DROP TABLE x; */ CREATE TABLE "T" ("A" integer, a integer); -- TRUNCATE z',
  );
  assert.equal(r.statements.length, 1);
  assert.equal(r.statements[0].kind, "create-table");
});
test("malformed and client syntax do not acquire grammar spans", () => {
  for (const sql of ["SELECT 'open", "\\i file.sql", "COPY t FROM STDIN;"]) {
    const r = summarizeGrammar(sql);
    assert.notEqual(r.status, "partial");
    assert.deepEqual(r.statements, []);
    assert.equal(r.executable, false);
  }
});
const fixture = JSON.parse(
  await readFile(
    new URL("../fixtures/catalog/postgresql.json", import.meta.url),
    "utf8",
  ),
);
test("normalizes explicit catalog metadata deterministically and labels omissions", () => {
  const input = structuredClone(fixture);
  input.tables[0].columns.reverse();
  assert.deepEqual(normalizeCatalog(input), normalizeCatalog(fixture));
  const s = normalizeCatalog(input);
  assert.equal(s.provenance, "declared-metadata");
  assert.equal(s.completeness, "partial");
  assert.ok(s.omissions.includes("LIVE_CATALOG_UNVERIFIED"));
  assert.deepEqual(
    s.tables[0].columns.map((c) => c.ordinal),
    [1, 2],
  );
});
test("rejects duplicates, invalid types, scope escape and orphan columns", () => {
  const mutations = [
    (f) => f.tables.push(structuredClone(f.tables[0])),
    (f) => (f.tables[0].columns[1].ordinal = 1),
    (f) => (f.tables[0].columns[0].type = "text; SELECT 1"),
    (f) => (f.tables[0].namespace = "outside"),
    (f) => (f.tables[0].indexes[0].columns = ["missing"]),
    (f) => (f.tables[0].columns[0].defaultExpression = "SECRET_CANARY"),
    (f) => (f.tables[0].constraints[0].validated = "true"),
  ];
  for (const change of mutations) {
    const input = structuredClone(fixture);
    change(input);
    assert.throws(() => normalizeCatalog(input));
  }
});
test("foreign reference arity and case-sensitive identities", () => {
  const input = structuredClone(fixture);
  input.tables[0].constraints.push({
    name: "fk",
    kind: "foreign",
    columns: ["id"],
    validated: false,
    references: { namespace: "public", table: "Parent", columns: ["ID"] },
  });
  assert.equal(
    normalizeCatalog(input).tables[0].constraints[0].references.table,
    "Parent",
  );
  input.tables[0].constraints[1].references.columns = ["ID", "tenant"];
  assert.throws(() => normalizeCatalog(input), /REFERENCE_ARITY/);
});
test("discovery integrates grammar and never exports SQL text", async () => {
  const report = await discover(await realpath("fixtures"), "migrations", "16");
  assert.equal(report.migrations[0].grammar.statements[0].kind, "create-table");
  assert.equal(report.migrations[1].grammar.status, "partial");
  assert.ok(!JSON.stringify(report).includes("ARS"));
  assert.equal(report.engine.grammarInspection, "partial");
});
