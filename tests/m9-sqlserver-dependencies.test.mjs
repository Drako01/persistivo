import test from "node:test";
import assert from "node:assert/strict";
import { inspectSqlServerStatic } from "../dist/packages/core/src/sqlserver-static.js";
import { sqlServerDependencyCollector } from "../dist/packages/adapters/src/sqlserver-static-dependencies.js";

test("SQL Server dependency review binds qualified names across migrations without exposing names", () => {
  const c = sqlServerDependencyCollector();
  inspectSqlServerStatic("CREATE TABLE [private].[Parent] (id INT PRIMARY KEY);", ref => c.capture(1,ref));
  inspectSqlServerStatic("CREATE TABLE private.Child (id INT REFERENCES private.Parent(id));\nGO\nDROP TABLE private.Parent;", ref => c.capture(2,ref));
  inspectSqlServerStatic("UPDATE private.Parent SET id=2; UPDATE Parent SET id=3;", ref => c.capture(3,ref));
  const result = c.review();
  assert.equal(result.edges.length,2);
  assert.equal(result.edges[0].operation,"foreign-key");
  assert.equal(result.edges[0].to.file,1);
  assert.equal(result.edges[1].operation,"drop");
  assert.equal(result.unresolved.length,2);
  assert.equal(result.coverage,"partial");
  assert.doesNotMatch(JSON.stringify(result),/private|Parent|Child/);
});

test("case ambiguity and cross-database references are not guessed", () => {
  const c = sqlServerDependencyCollector();
  inspectSqlServerStatic("CREATE TABLE dbo.Sample (id INT); UPDATE dbo.sample SET id=1; DROP TABLE other.dbo.Sample;", ref => c.capture(1,ref));
  const result = c.review();
  assert.equal(result.edges.length,0);
  assert.equal(result.unresolved.length,2);
  assert.equal(result.unresolved[1].identitySha256,null);
});
