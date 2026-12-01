import {inspectPostgres} from "./lexical.js";
export const workspaceSchema="persistivo_workspace";
export const workspaceRole="persistivo_workspace";
export const workspacePolicy="postgres-workspace-subset-v1";
export const workspaceLimits=Object.freeze({statements:100,columns:32,tables:32,statementBytes:1024,files:100});
function fail():never{throw Error("WORKSPACE_SQL_UNSUPPORTED");}
type Column={name:string;type:string;notNull:boolean;primary:boolean;unique:boolean};
export type WorkspaceOperation=
 |{kind:"create-table";table:string;columns:Column[]}
 |{kind:"add-column";table:string;column:Column}
 |{kind:"drop-column";table:string;column:string}
 |{kind:"rename-column";table:string;column:string;next:string}
 |{kind:"set-not-null"|"drop-not-null";table:string;column:string}
 |{kind:"create-index";table:string;name:string;columns:string[];unique:boolean}
 |{kind:"drop-index";name:string};
const reserved=new Set(["public","information_schema","postgres","pg_catalog"]);
function identifier(v:string){
 if(!/^[a-z][a-z0-9_]{0,39}$/.test(v)||v.startsWith("pg_")||v.startsWith("persistivo_")||reserved.has(v))return fail();return v;
}
const quote=(n:string)=>'"'+identifier(n)+'"';
const scoped=(n:string)=>'"'+workspaceSchema+'".'+quote(n);
const baseTypes=new Set(["smallint","integer","bigint","text","boolean","date","uuid"]);
class Parser{
 private i=0;
 constructor(private readonly t:string[]){}
 private take(s:string){if(this.t[this.i]!==s)return false;this.i++;return true;}
 private need(s:string){if(!this.take(s))fail();}
 private id(){return identifier(this.t[this.i++]??"");}
 private number(max:number){const v=this.t[this.i++]??"";if(!/^[1-9]\d{0,5}$/.test(v)||Number(v)>max)return fail();return Number(v);}
 private type(){
  const t=this.t[this.i++]??"";
  if(baseTypes.has(t))return t;
  if(t==="varchar"){this.need("(");const n=this.number(4096);this.need(")");return "varchar("+n+")";}
  return fail();
 }
 private column():Column{
  const name=this.id(),type=this.type();
  const notNull=this.take("not");if(notNull)this.need("null");
  const primary=this.take("primary");if(primary)this.need("key");
  const unique=!primary&&this.take("unique");
  return {name,type,notNull:notNull||primary,primary,unique};
 }
 private list(){
  this.need("(");const a=[this.id()];while(this.take(",")){a.push(this.id());if(a.length>workspaceLimits.columns)fail();}
  this.need(")");if(new Set(a).size!==a.length)fail();return a;
 }
 parse():WorkspaceOperation{
  let op:WorkspaceOperation;
  if(this.take("create")){
   const unique=this.take("unique");
   if(this.take("table")){
    if(unique)fail();const table=this.id();this.need("(");const columns=[this.column()];
    while(this.take(",")){columns.push(this.column());if(columns.length>workspaceLimits.columns)fail();}
    this.need(")");
    if(new Set(columns.map(c=>c.name)).size!==columns.length||columns.filter(c=>c.primary).length>1)fail();
    op={kind:"create-table",table,columns};
   }else{
    this.need("index");const name=this.id();this.need("on");const table=this.id();
    op={kind:"create-index",table,name,columns:this.list(),unique};
   }
  }else if(this.take("alter")){
   this.need("table");const table=this.id();
   if(this.take("add")){this.need("column");op={kind:"add-column",table,column:this.column()};}
   else if(this.take("drop")){this.need("column");op={kind:"drop-column",table,column:this.id()};}
   else if(this.take("rename")){this.need("column");const column=this.id();this.need("to");op={kind:"rename-column",table,column,next:this.id()};}
   else{
    this.need("alter");this.need("column");const column=this.id();
    const kind=this.take("set")?"set-not-null":this.take("drop")?"drop-not-null":fail();
    this.need("not");this.need("null");op={kind,table,column};
   }
  }else if(this.take("drop")){this.need("index");op={kind:"drop-index",name:this.id()};}
  else return fail();
  this.need(";");if(this.i!==this.t.length)fail();return op;
 }
}
// Never execute original bytes. Lexical boundaries + closed grammar + reconstruction
// ensure all objects are confined to the explicitly owned schema.
export function parseWorkspaceStatement(raw:string){
 if(!raw||raw.length>workspaceLimits.statementBytes||!/^[A-Za-z0-9_(),; \t\r\n]+$/.test(raw))return fail();
 const lexical=inspectPostgres(raw);
 if(lexical.status!=="partial"||lexical.spans.length!==1||raw[lexical.spans[0]!.end-1]!==";")return fail();
 const t=raw.toLowerCase().match(/[a-z][a-z0-9_]*|\d+|[(),;]/g);
 if(!t||t.join("")!==raw.toLowerCase().replace(/\s/g,""))return fail();
 return new Parser(t).parse();
}
function columnSql(c:Column){
 const validType=baseTypes.has(c.type)||/^varchar\([1-9]\d{0,3}\)$/.test(c.type)&&Number(c.type.slice(8,-1))<=4096;
 if(!validType||typeof c.notNull!=="boolean"||typeof c.primary!=="boolean"||typeof c.unique!=="boolean"||c.primary&&(!c.notNull||c.unique))fail();
 return quote(c.name)+" "+c.type+(c.notNull?" NOT NULL":"")+(c.primary?" PRIMARY KEY":c.unique?" UNIQUE":"");
}
export function compileWorkspaceOperation(op:WorkspaceOperation):string{
 switch(op.kind){
  case "create-table":return "CREATE TABLE "+scoped(op.table)+" ("+op.columns.map(columnSql).join(", ")+")";
  case "add-column":return "ALTER TABLE "+scoped(op.table)+" ADD COLUMN "+columnSql(op.column);
  case "drop-column":return "ALTER TABLE "+scoped(op.table)+" DROP COLUMN "+quote(op.column)+" RESTRICT";
  case "rename-column":return "ALTER TABLE "+scoped(op.table)+" RENAME COLUMN "+quote(op.column)+" TO "+quote(op.next);
  case "set-not-null":case "drop-not-null":return "ALTER TABLE "+scoped(op.table)+" ALTER COLUMN "+quote(op.column)+(op.kind==="set-not-null"?" SET NOT NULL":" DROP NOT NULL");
  case "create-index":return "CREATE "+(op.unique?"UNIQUE ":"")+"INDEX "+quote(op.name)+" ON "+scoped(op.table)+" ("+op.columns.map(quote).join(", ")+")";
  case "drop-index":return "DROP INDEX "+scoped(op.name)+" RESTRICT";
  default:return fail();
 }
}
export function validateWorkspaceSequence(operations:readonly WorkspaceOperation[]){
 if(!operations.length||operations.length>workspaceLimits.statements)fail();
 const tables=new Map<string,Map<string,Column>>(),indexes=new Map<string,{table:string;columns:string[];unique:boolean}>();
 const blocked=()=>{throw Error("WORKSPACE_PRECONDITION_BLOCKED");};
 for(const op of operations){
  if(op.kind==="create-table"){
   if(tables.has(op.table)||indexes.has(op.table)||tables.size>=workspaceLimits.tables)blocked();
   tables.set(op.table,new Map(op.columns.map(c=>[c.name,{...c}])));
   continue;
  }
  if(op.kind==="drop-index"){if(!indexes.delete(op.name))blocked();continue;}
  const table=tables.get(op.table);if(!table)return blocked();
  if(op.kind==="create-index"){
   if(tables.has(op.name)||indexes.has(op.name)||op.columns.some(c=>!table.has(c)))blocked();
   indexes.set(op.name,{table:op.table,columns:[...op.columns],unique:op.unique});continue;
  }
  if(op.kind==="add-column"){
   if(table.has(op.column.name)||table.size>=workspaceLimits.columns||op.column.primary&&[...table.values()].some(c=>c.primary))blocked();
   table.set(op.column.name,{...op.column});continue;
  }
  const col=table.get(op.column);if(!col)return blocked();
  if(op.kind==="drop-column"){
   if(col.primary||col.unique||table.size===1||[...indexes.values()].some(i=>i.table===op.table&&i.columns.includes(op.column)))blocked();
   table.delete(op.column);
  }else if(op.kind==="rename-column"){
   if(table.has(op.next))blocked();
   table.delete(op.column);table.set(op.next,{...col,name:op.next});
   for(const i of indexes.values())if(i.table===op.table)i.columns=i.columns.map(c=>c===op.column?op.next:c);
  }else{
   if(op.kind==="drop-not-null"&&col.primary)blocked();
   col.notNull=op.kind==="set-not-null";
  }
 }
 const model=[...tables].sort(([a],[b])=>a.localeCompare(b,"en")).map(([table,cols])=>({table,columns:[...cols.values()].sort((a,b)=>a.name.localeCompare(b.name,"en")).map(c=>({...c}))}));
 return {tables:model,indexes:[...indexes].sort(([a],[b])=>a.localeCompare(b,"en")).map(([name,i])=>({name,...i}))};
}
