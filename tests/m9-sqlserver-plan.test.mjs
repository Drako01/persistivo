import test from "node:test";
import assert from "node:assert/strict";
import { compileSqlServerFixturePlan } from "../dist/packages/core/src/sqlserver-fixture-plan.js";
import {
  sqlServerRuntimePolicy,
  sqlServerCreateArgs,
  sqlServerClientArgs,
  sqlServerPasswordArgs,
  inspectSqlServerImage,
} from "../dist/packages/core/src/sqlserver-runtime-policy.js";
const plan = {
  schemaVersion: 1,
  kind: "sqlserver-synthetic-plan",
  version: "16.0.1000.6",
  seed: 42,
  rows: 12,
  variant: "safe",
  license: "developer-nonproduction",
};
test("SQL Server typed fixture compiles deterministic T-SQL, not user scripts", () => {
  const p = compileSqlServerFixturePlan(plan);
  assert.deepEqual(p, compileSqlServerFixturePlan(plan));
  assert.deepEqual(p.forward, p.up);
  assert.ok(p.setup.some((s) => s.includes("ROLLBACK TRAN;")));
  assert.ok(p.setup.some((s) => s.includes("SAVE TRAN persistivo_savepoint")));
  assert.ok(p.up.some((s) => s.startsWith("UPDATE")));
  assert.equal(p.beforeChecks[0].expected, 12);
  const regression = compileSqlServerFixturePlan({
    ...plan,
    variant: "regressed",
  });
  assert.ok(!regression.up.some((s) => s.startsWith("UPDATE")));
  assert.equal(
    regression.afterChecks.find((c) => c.id === "missing-currency").expected,
    0,
  );
  assert.throws(() =>
    compileSqlServerFixturePlan({ ...plan, sql: "DROP DATABASE master" }),
  );
  assert.throws(() =>
    compileSqlServerFixturePlan({ ...plan, license: "production" }),
  );
});
test("SQL Server only uses locally installed Microsoft image and stdin credential transport", () => {
  const digest = "sha256:" + "a".repeat(64),
    image = "sha256:" + "b".repeat(64),
    id = "c".repeat(64);
  const p = sqlServerRuntimePolicy(plan.version, digest);
  const args = sqlServerCreateArgs(image, "d".repeat(32));
  assert.equal(
    inspectSqlServerImage(
      [
        {
          Id: image,
          Os: "linux",
          Architecture: "amd64",
          RepoDigests: [p.image],
          Config: { Volumes: { "/var/opt/mssql": {} } },
        },
      ],
      p,
    ),
    image,
  );
  assert.ok(args.includes("never"));
  assert.ok(args.includes("ACCEPT_EULA=Y"));
  assert.ok(args.includes("MSSQL_PID=Developer"));
  assert.ok(!args.some((a) => a.startsWith("MSSQL_SA_PASSWORD=")));
  assert.ok(!args.includes("--publish"));
  assert.equal(sqlServerClientArgs(id, "sa", "master")[2], "-i");
  assert.equal(sqlServerPasswordArgs(id)[2], "-i");
  assert.throws(() => sqlServerClientArgs(id, "sa", "other"));
  assert.throws(() => sqlServerRuntimePolicy("16.0.1000.6", "latest"));
});

test("SQL Server CLI and UI share typed plan inspection and never expose SQL", async () => {
  const { mkdtemp, realpath, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { dispatch } = await import("../dist/packages/cli/src/commands.js");
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-sqlserver-plan-")),
  );
  try {
    await writeFile(join(root, "plan.json"), JSON.stringify(plan));
    const result = await dispatch([
      "sqlserver-fixture-plan",
      root,
      "plan.json",
    ]);
    assert.equal(result.code, 4);
    assert.equal(result.stderr, "");
    assert.doesNotMatch(result.stdout, /CREATE TABLE|UPDATE|SELECT COUNT/);
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const ui = projectProductResult(
        locale,
        "sqlServerFixturePlan",
        JSON.parse(result.stdout),
      );
      assert.ok(ui.metrics.some((row) => row[1] === "SQL Server"));
      assert.equal(ui.tables[0].rows.length, 4);
      assert.equal(ui.tables[1].rows.length, 6);
      assert.ok(
        ui.tables[1].rows.some((row) => row[0] === "key-value-mismatch"),
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("SQL Server checks exact synthetic values and full expected index shape", () => {
  const compiled = compileSqlServerFixturePlan({
    ...plan,
    variant: "same-total",
  });
  assert.ok(compiled.up.some((sql) => sql.includes("CASE [id] WHEN 1")));
  const check = compiled.afterChecks.find((c) => c.id === "key-value-mismatch");
  assert.equal(check.expected, 0);
  assert.match(
    check.sql,
    /NOT EXISTS .*expected\.\[id\]=actual\.\[id\] AND expected\.\[amount\]=actual\.\[amount\]/,
  );
  assert.deepEqual(
    compiled.beforeChecks.find((c) => c.id === check.id),
    check,
  );
  assert.match(
    compiled.afterChecks.find((c) => c.id === "currency-index").sql,
    /is_disabled=0/,
  );
  assert.match(
    compiled.afterChecks.find((c) => c.id === "nullable-currency").sql,
    /system_type_id=175/,
  );
});
