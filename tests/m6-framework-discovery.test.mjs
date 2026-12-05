import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { classifyFrameworkPaths } from "../dist/packages/core/src/framework-discovery.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";

test("native discovery sorts versioned migrations before repeatables and binds exact rollback pairs", () => {
  const flyway = classifyFrameworkPaths("flyway", ["sql/R__view.sql", "sql/V2__two.sql", "sql/V1__one.sql"]);
  assert.deepEqual(flyway.migrations.map(m => m.id), ["1", "2", "R__view"]);
  assert.throws(() => classifyFrameworkPaths("flyway", ["V1__a.sql", "V1_0__b.sql"]));
  const paired = classifyFrameworkPaths("go-migrate", ["001_a.up.sql", "001_a.down.sql", "003_b.up.sql"]);
  assert.equal(paired.migrations[0].down, "001_a.down.sql");
  assert.deepEqual(paired.gaps, [{ after: "1", before: "3" }]);
  assert.throws(() => classifyFrameworkPaths("go-migrate", ["001_a.up.sql", "001_b.down.sql"]));
  assert.throws(() => classifyFrameworkPaths("go-migrate", ["001_a.down.sql"]));
  assert.throws(() => classifyFrameworkPaths("prisma", ["../migration.sql"]));
  assert.throws(() => classifyFrameworkPaths("typeorm", ["a.sql"]));
});

test("CLI discovers independent phases without exposing SQL or executing migration files", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-discover-")));
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(join(root, "migrations", "001_orders.up.sql"), "CREATE TABLE private_canary(id int);");
    await writeFile(join(root, "migrations", "001_orders.down.sql"), "DROP TABLE private_canary;");
    const args = ["framework-discover", root, "go-migrate", "postgresql", "16.16", "migrations"];
    const report = await dispatch(args);
    assert.equal(report.stderr, "");
    const result = JSON.parse(report.stdout);
    assert.equal(result.migrations[0].upReview.statements, 1);
    assert.equal(result.migrations[0].downReview.statements, 1);
    assert.equal(result.executable, false);
    assert.doesNotMatch(report.stdout, /private_canary/);
    await writeFile(join(root, "migrations", "002_script.py"), "raise RuntimeError()");
    assert.equal((await dispatch(args)).stderr, "FRAMEWORK_DISCOVERY_BLOCKED\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Goose native phases use each declared relational lexer and retain rollback source lines",async()=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),"persistivo-goose-matrix-")));
  try {
    await mkdir(join(root,"migrations"));
    const source="-- +goose Up\nCREATE TABLE private_canary(id int);\n-- +goose Down\nDROP TABLE private_canary;\n";
    await writeFile(join(root,"migrations","001_orders.sql"),source);
    for (const [engine,version] of [["postgresql","16.16"],["mysql","8.4.4"],["mariadb","11.4.5"],["sqlite","3.49.1"]]) {
      const report=await dispatch(["framework-discover",root,"goose",engine,version,"migrations"]);
      assert.equal(report.stderr,"");
      const migration=JSON.parse(report.stdout).migrations[0];
      assert.equal(migration.upReview.statements,1);
      assert.equal(migration.downReview.statements,1);
      assert.equal(migration.downReview.spans[0].line,4);
      const selection={schemaVersion:1,kind:"framework-phase-selection",framework:"goose",engine,version,entries:[{id:"1",up:"migrations/001_orders.sql",down:null,dependsOn:[],nativeCombined:true}]};
      await writeFile(join(root,"phases.json"),JSON.stringify(selection));
      const phases=await dispatch(["framework-phase-review",root,"phases.json"]);
      assert.equal(phases.stderr,"");
      assert.equal(JSON.parse(phases.stdout).rollbackVerified,false);
    }
    await writeFile(join(root,"migrations","001_orders.sql"),source.replace("DROP TABLE private_canary;","DELIMITER //"));
    assert.equal((await dispatch(["framework-discover",root,"goose","mysql","8.4.4","migrations"])).stdout,"");
  } finally { await rm(root,{recursive:true,force:true}); }
});
