import { generateSyntheticFixture } from "./synthetic-fixture.js";
import { parseIntegrityCase,type Mutation } from "./integrity-contract.js";

export type Dataset=Pick<ReturnType<typeof generateSyntheticFixture>,"customers"|"orders">;
function mutate(data:Dataset,m:Mutation):void{
  if(m.kind==="backfill-references"){
    for(const row of data.orders)if(row.reference===null||row.reference==="")row.reference="synthetic-backfill-"+row.id;
    return;
  }
  if(m.kind==="drop-customer"){
    const index=data.customers.findIndex(c=>c.id===m.id);
    if(index===-1)throw new Error("SIMULATION_TARGET_MISSING");
    data.customers.splice(index,1);return;
  }
  const matches=data.orders.filter(o=>o.id===m.id);
  if(matches.length!==1)throw new Error("SIMULATION_TARGET_AMBIGUOUS_OR_MISSING");
  const row=matches[0]!;
  switch(m.kind){
    case "drop-order":data.orders.splice(data.orders.indexOf(row),1);break;
    case "duplicate-order":data.orders.push({...row});break;
    case "orphan-order":row.customerId=10001;break;
    case "alter-amount":row.amountCents=-1;break;
    case "clear-reference":row.reference=null;break;
    case "mark-paid":row.status="paid";break;
  }
}
export function simulateIntegrityCase(input:unknown){
  const scenario=parseIntegrityCase(input),generated=generateSyntheticFixture(scenario.fixture);
  const before:Dataset={customers:generated.customers,orders:generated.orders};
  const after:Dataset={customers:before.customers.map(c=>({...c})),orders:before.orders.map(o=>({...o}))};
  let applied=0;
  try{for(const mutation of scenario.mutations){mutate(after,mutation);applied++;}}
  catch{return {scenario,before,after,applied,complete:false as const};}
  return {scenario,before,after,applied,complete:true as const};
}
