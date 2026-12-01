import type { Snapshot } from "./catalog.js";
type Identity = [string,string];
export type Edge = { from: Identity; to: Identity; constraint: string; status: "resolved" | "missing-table" | "missing-column" | "unvalidated-target" };
const key=(id:Identity)=>JSON.stringify(id);
export function catalogDependencies(snapshot: Snapshot) {
  const nodes: Identity[]=snapshot.tables.map(t=>[t.namespace,t.name]);
  const tables=new Map(snapshot.tables.map(t=>[key([t.namespace,t.name]),t]));
  const edges: Edge[]=[];
  for(const table of snapshot.tables)for(const c of table.constraints){
    if(c.kind!=="foreign"||!c.references)continue;
    const to:Identity=[c.references.namespace,c.references.table],target=tables.get(key(to));
    let status:Edge["status"]="resolved";
    if(!target)status="missing-table";
    else if(c.references.columns.some(name=>!target.columns.some(column=>column.name===name)))status="missing-column";
    else if(!target.constraints.some(k=>(k.kind==="primary"||k.kind==="unique")&&k.validated&&JSON.stringify(k.columns)===JSON.stringify(c.references!.columns)))status="unvalidated-target";
    edges.push({from:[table.namespace,table.name],to,constraint:c.name,status});
  }
  // Kahn residual includes cycles AND their blocked dependents; never call every residual node cyclic.
  const pending=new Map(nodes.map(n=>[key(n),0]));
  const dependents=new Map<string,string[]>();
  for(const e of edges)if(e.status==="resolved"){
    const from=key(e.from),to=key(e.to);
    pending.set(from,pending.get(from)!+1);
    const group=dependents.get(to)??[];group.push(from);dependents.set(to,group);
  }
  const queue=[...pending].filter(([,n])=>n===0).map(([id])=>id).sort();
  const visited=new Set<string>();
  for(let i=0;i<queue.length;i++){
    const current=queue[i]!;visited.add(current);
    for(const dependent of dependents.get(current)??[]){
      const n=pending.get(dependent)!-1;pending.set(dependent,n);if(n===0)queue.push(dependent);
    }
  }
  return {nodes,edges,cycleOrBlocked:nodes.filter(n=>!visited.has(key(n))), unresolved:edges.filter(e=>e.status!=="resolved").length, executable:false as const, completeness:"partial" as const};
}
