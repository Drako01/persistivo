import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {compileRelationalPlan,compilePostgresInvariantChecks} from "../dist/packages/core/src/relational-plan.js";
import {m4Plan} from "./m4-real-fixture.mjs";
test("SQLite actual foreign key structure is observed via native pragma",()=>{
  const db=new DatabaseSync(":memory:");
  try{
    db.exec("CREATE TABLE parent(a INTEGER,b INTEGER,PRIMARY KEY(a,b));CREATE TABLE orders(id INTEGER PRIMARY KEY,a INTEGER,b INTEGER,FOREIGN KEY(a,b) REFERENCES parent(a,b))");
    const p=m4Plan("sqlite","3.49.1");
    p.afterChecks.push({id:"fk_shape",kind:"required-object",table:"orders",object:"foreign-key",columns:["a","b"],targetTable:"parent",targetColumns:["a","b"],expected:1});
    const c=compileRelationalPlan(p).afterChecks.at(-1);
    assert.equal(db.prepare(c.sql).get().metric,1);
    p.afterChecks.at(-1).targetColumns=["b","a"];
    assert.equal(db.prepare(compileRelationalPlan(p).afterChecks.at(-1).sql).get().metric,0);
  }finally{db.close();}
});
test("native unique-index requirements use engine catalogs and exact identifiers",()=>{
  const spec={id:"uniq",kind:"required-object",object:"unique-index",table:"orders",constraint:"unique_id",expected:1};
  assert.match(compilePostgresInvariantChecks([spec])[0].sql,/indisunique AND i.indisvalid/);
  for(const [engine,version] of [["mysql","8.4.4"],["mariadb","11.4.5"]]){
    const p=m4Plan(engine,version);p.afterChecks.push(spec);
    assert.match(compileRelationalPlan(p).afterChecks.at(-1).sql,/information_schema.statistics/);
    p.afterChecks.at(-1).constraint="bad;drop";
    assert.throws(()=>compileRelationalPlan(p));
  }
});
