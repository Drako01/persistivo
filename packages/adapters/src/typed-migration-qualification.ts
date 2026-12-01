import {planTypedMigration} from "../../core/src/typed-migration-plan.js";
import {classifyGroupOutcome,reconcileGroupObservation,type CommandOutcome} from "../../core/src/typed-migration-outcome.js";
import {compileTypedGroup,snapshotSql,typedSetup} from "./typed-migration-sql.js";
import {observeTypedSnapshot} from "./typed-migration-observation.js";
import {hash} from "./runtime-preflight.js";
import {initialFixtureState} from "../../core/src/typed-migration-state.js";
// Fixed in-code program only. Not read from workspace files. The injected transport is
// used solely by the isolated integration harness, never by the extension or public CLI.
const g=(mode:"commit"|"rollback",expected:"success"|"constraint-failure",kinds:readonly string[])=>({mode,expected,operations:kinds.map(kind=>({kind}))});
export const qualificationProgram=()=>({schemaVersion:1,kind:"typed-fixture-migration",groups:[
 g("rollback","constraint-failure",["add-reference","require-reference"]),
 g("commit","success",["add-reference","backfill-reference","require-reference","add-index"]),
 g("rollback","success",["add-status","backfill-status","require-status"]),
 g("commit","success",["add-status","backfill-status","require-status","add-amount-check","validate-amount-check"]),
 g("rollback","success",["drop-index","relax-reference","drop-reference"]),
 g("commit","success",["drop-index","relax-reference","drop-reference","relax-status","drop-status","drop-amount-check"])
]});
export type QualificationTransport={query:(fixedSql:string)=>Promise<string>;execute:(fixedSql:string)=>Promise<CommandOutcome>};
type Check={ordinal:number;statementSha256:string;beforeSha256:string|null;afterSha256:string|null;outcome:string;result:"PASS"|"FAIL"|"BLOCKED"|"INCONCLUSIVE"};
export async function qualifyTypedFixture(transport:QualificationTransport){
 const plan=planTypedMigration(qualificationProgram()),checks:Check[]=[];
 const report={kind:"typed-fixture-qualification" as const,policy:plan.policy,programSha256:hash(JSON.stringify(qualificationProgram())),checks,verdict:"BLOCKED" as const,release:"INCONCLUSIVE" as const,userMigrationsExecuted:false as const};
 if(plan.blocked)return {...report,result:"BLOCKED" as const};
 try{
  if(await transport.query(typedSetup)!=="")return {...report,result:"FAIL" as const};
  observeTypedSnapshot(await transport.query(snapshotSql(initialFixtureState())),initialFixtureState());
 }catch{return {...report,result:"INCONCLUSIVE" as const};}
 for(const group of plan.groups){
  const statement=compileTypedGroup(group);
  const entry:Check={ordinal:group.ordinal,statementSha256:hash(statement),beforeSha256:null,afterSha256:null,outcome:"NOT_RUN",result:"INCONCLUSIVE"};checks.push(entry);
  try{entry.beforeSha256=observeTypedSnapshot(await transport.query(snapshotSql(group.before)),group.before).sha256;}
  catch{entry.result="BLOCKED";return {...report,result:"BLOCKED" as const};}
  let outcome:CommandOutcome;
  try{outcome=await transport.execute(statement);}catch{outcome={kind:"unknown"};}
  entry.outcome=classifyGroupOutcome(group,outcome);
  if(entry.outcome==="INCONCLUSIVE"){return {...report,result:"INCONCLUSIVE" as const};}
  if(entry.outcome==="FAIL"||entry.outcome==="BLOCKED"){entry.result=entry.outcome;return {...report,result:entry.result};}
  let raw:string;
  try{raw=await transport.query(snapshotSql(group.after));}catch{return {...report,result:"INCONCLUSIVE" as const};}
  try{entry.afterSha256=observeTypedSnapshot(raw,group.after).sha256;entry.result=reconcileGroupObservation(entry.outcome as ReturnType<typeof classifyGroupOutcome>,true);}
  catch{entry.result="FAIL";}
  if(entry.result!=="PASS")return {...report,result:entry.result};
 }
 return {...report,result:"PASS" as const};
}
