import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,realpath,mkdir,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,dirname } from "node:path";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { reviewFrameworkPhases } from "../dist/packages/adapters/src/framework-phase-review.js";

test("all seven framework phase contracts support explicit SQL exports without loading scripts",async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),"persistivo-phases-")));
 try{
  for(const [framework,id,up,down,combined] of [
    ["flyway","1","V1__init.sql","U1__init.sql",false],
    ["liquibase","owner.1","liquibase-up.sql","liquibase-down.sql",false],
    ["prisma","20261204000000","20261204000000_init/migration.sql",null,false],
    ["typeorm","Init1760000000000","typeorm-up.sql","typeorm-down.sql",false],
    ["alembic","a1234","alembic-up.sql","alembic-down.sql",false],
    ["go-migrate","1","001_init.up.sql","001_init.down.sql",false],
    ["goose","1","001_init.sql",null,true],
  ]){
    await mkdir(dirname(join(root,up)),{recursive:true});
    await writeFile(join(root,up),combined?"-- +goose Up\nCREATE TABLE private_canary(id int);\n-- +goose Down\nDROP TABLE private_canary;\n":"CREATE TABLE private_canary(id int);");
    if(down)await writeFile(join(root,down),"DROP TABLE private_canary;");
    const config={schemaVersion:1,kind:"framework-phase-selection",framework,engine:"postgresql",version:"16.16",entries:[{id,up,down,dependsOn:[],nativeCombined:combined}]};
    await writeFile(join(root,"phases.json"),JSON.stringify(config));
    const result=await dispatch(["framework-phase-review",root,"phases.json"]);
    assert.equal(result.stderr,"",framework);
    const report=JSON.parse(result.stdout);
    assert.equal(report.rollbackVerified,false);
    assert.equal(report.migrations[0].upReview.statements,1);
    assert.equal(report.migrations[0].rollback,down||combined?"declared":"unknown");
    assert.doesNotMatch(result.stdout,/private_canary/);
    if(down||combined){
      let targets;
      await reviewFrameworkPhases(root,"phases.json",undefined,value=>{targets=value;});
      assert.ok(targets.some(t=>t.relativePath===(down??up)));
    }
  }
 }finally{await rm(root,{recursive:true,force:true});}
});
test("phase path pairing rejects mixed identities and executable ORM files",async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),"persistivo-phase-block-")));
 try{
  const base={schemaVersion:1,kind:"framework-phase-selection",framework:"go-migrate",engine:"postgresql",version:"16.16"};
  for(const e of [{id:"1",up:"001_a.up.sql",down:"001_b.down.sql",dependsOn:[],nativeCombined:false},{id:"1",up:"001_a.up.sql",down:"run.py",dependsOn:[],nativeCombined:false}]){
    await writeFile(join(root,"phases.json"),JSON.stringify({...base,entries:[e]}));
    assert.equal((await dispatch(["framework-phase-review",root,"phases.json"])).stderr,"FRAMEWORK_PHASE_BLOCKED\n");
  }
 }finally{await rm(root,{recursive:true,force:true});}
});

test("Flyway phase review rejects mismatched undo versions and reversed native ordering", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-flyway-phases-")));
  try {
    for (const file of ["V1__one.sql", "V2__two.sql", "U1__undo.sql", "U2__undo.sql"])
      await writeFile(join(root, file), "SELECT 1;");
    const base = { schemaVersion: 1, kind: "framework-phase-selection", framework: "flyway", engine: "postgresql", version: "16.16" };
    const one = { id: "1", up: "V1__one.sql", down: "U1__undo.sql", dependsOn: [], nativeCombined: false };
    const two = { id: "2", up: "V2__two.sql", down: "U2__undo.sql", dependsOn: [], nativeCombined: false };
    const inspect = async entries => {
      await writeFile(join(root, "phases.json"), JSON.stringify({ ...base, entries }));
      return dispatch(["framework-phase-review", root, "phases.json"]);
    };
    assert.equal((await inspect([one, two])).stderr, "");
    assert.equal((await inspect([{ ...one, down: "U2__undo.sql" }])).stderr, "FRAMEWORK_PHASE_BLOCKED\n");
    assert.equal((await inspect([two, one])).stderr, "FRAMEWORK_PHASE_BLOCKED\n");
    assert.equal((await inspect([{ ...one, down: "V2__two.sql" }])).stderr, "FRAMEWORK_PHASE_BLOCKED\n");
  } finally { await rm(root, { recursive: true, force: true }); }
});
