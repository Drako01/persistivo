import test from "node:test";
import assert from "node:assert/strict";
import { inspectSqlServerStatic } from "../dist/packages/core/src/sqlserver-static.js";
import { sqlServerDependencyCollector } from "../dist/packages/adapters/src/sqlserver-static-dependencies.js";

test("SQL Server dependency review binds qualified names across migrations without exposing names", () => {
  const c = sqlServerDependencyCollector();
  inspectSqlServerStatic(
    "CREATE TABLE [private].[Parent] (id INT PRIMARY KEY);",
    (ref) => c.capture(1, ref),
  );
  inspectSqlServerStatic(
    "CREATE TABLE private.Child (id INT REFERENCES private.Parent(id));\nGO\nDROP TABLE private.Parent;",
    (ref) => c.capture(2, ref),
  );
  inspectSqlServerStatic(
    "UPDATE private.Parent SET id=2; UPDATE Parent SET id=3;",
    (ref) => c.capture(3, ref),
  );
  const result = c.review();
  assert.equal(result.edges.length, 2);
  assert.equal(result.edges[0].operation, "foreign-key");
  assert.equal(result.edges[0].to.file, 1);
  assert.equal(result.edges[1].operation, "drop");
  assert.equal(result.unresolved.length, 2);
  assert.equal(result.coverage, "partial");
  assert.doesNotMatch(JSON.stringify(result), /private|Parent|Child/);
});

test("case ambiguity and cross-database references are not guessed", () => {
  const c = sqlServerDependencyCollector();
  inspectSqlServerStatic(
    "CREATE TABLE dbo.Sample (id INT); UPDATE dbo.sample SET id=1; DROP TABLE other.dbo.Sample;",
    (ref) => c.capture(1, ref),
  );
  const result = c.review();
  assert.equal(result.edges.length, 0);
  assert.equal(result.unresolved.length, 2);
  assert.equal(result.unresolved[1].identitySha256, null);
});

test("duplicate definitions never resurrect a resolved identity and forward candidates remain unresolved", () => {
  const c = sqlServerDependencyCollector();
  const add = (file, sql) =>
    inspectSqlServerStatic(sql, (ref) => c.capture(file, ref));
  add(1, "UPDATE dbo.Future SET id=1;");
  add(2, "CREATE TABLE dbo.Future(id INT);");
  add(3, "CREATE TABLE dbo.Future(id INT);");
  add(4, "CREATE TABLE dbo.Future(id INT); UPDATE dbo.Future SET id=2;");
  const report = c.review();
  assert.equal(report.edges.length, 0);
  assert.equal(report.uncertain.length, 3);
  assert.equal(report.candidates.length, 0);
  const single = sqlServerDependencyCollector();
  inspectSqlServerStatic("UPDATE dbo.Later SET id=1;", (ref) =>
    single.capture(1, ref),
  );
  inspectSqlServerStatic("CREATE TABLE dbo.Later(id INT);", (ref) =>
    single.capture(2, ref),
  );
  const forward = single.review();
  assert.equal(forward.unresolved.length, 1);
  assert.equal(forward.candidates[0].to.file, 2);
  assert.equal(forward.edges.length, 0);
  assert.equal(forward.executable, false);
});

test("bounded DROP TABLE lists invalidate every explicitly named dependency", () => {
  const c = sqlServerDependencyCollector();
  inspectSqlServerStatic(
    "CREATE TABLE dbo.A(id INT); CREATE TABLE dbo.B(id INT);",
    (ref) => c.capture(1, ref),
  );
  const batches = inspectSqlServerStatic(
    "DROP TABLE IF EXISTS dbo.A, dbo.B; UPDATE dbo.A SET id=1; UPDATE dbo.B SET id=1;",
    (ref) => c.capture(2, ref),
  );
  assert.equal(batches[0].statements[0].risk, "potentially-destructive");
  const report = c.review();
  assert.equal(report.edges.filter((e) => e.operation === "drop").length, 2);
  assert.equal(report.unresolved.length, 2);
  assert.equal(report.executable, false);
});

test("malformed or cross-database DROP lists never partially invalidate a definition", () => {
  for (const sql of [
    "DROP TABLE dbo.A,;",
    "DROP TABLE dbo.A, other.dbo.B;",
  ]) {
    const refs = [];
    inspectSqlServerStatic(sql, (ref) => refs.push(ref));
    assert.equal(refs.length, 1);
    assert.equal(refs[0].identity, null);
  }
});
