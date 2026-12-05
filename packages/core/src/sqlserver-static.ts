import { splitSqlServerBatches } from "./sqlserver-batches.js";

type Token = { kind: "word" | "identifier" | "literal" | "symbol" | "number"; text: string; identity?: string };
function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const push = (kind: Token["kind"], text: string, identity?: string) => {
    if (tokens.length >= 100000) throw Error("TSQL_TOKEN_LIMIT");
    tokens.push(identity === undefined ? { kind, text } : { kind, text, identity });
  };
  while (i < source.length) {
    const c = source[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (source.startsWith("--", i)) {
      while (i < source.length && !/[\r\n]/.test(source[i]!)) i++;
      continue;
    }
    if (source.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < source.length && depth) {
        if (source.startsWith("/*", i)) { depth++; i += 2; }
        else if (source.startsWith("*/", i)) { depth--; i += 2; }
        else i++;
      }
      if (depth) throw Error("TSQL_UNTERMINATED_SOURCE");
      continue;
    }
    if (c === "'" || c === '"' || c === "[") {
      const close = c === "[" ? "]" : c;
      let closed = false;
      const start = ++i;
      while (i < source.length) {
        if (source[i++] === close) {
          if (source[i] === close) i++;
          else { closed = true; break; }
        }
      }
      if (!closed) throw Error("TSQL_UNTERMINATED_SOURCE");
      push(c === "'" ? "literal" : "identifier", "", c === "[" ? source.slice(start, i - 1).replace(/\]\]/g, "]") : undefined);
      continue;
    }
    if (/\d/.test(c)) {
      const start=i++;
      while(i<source.length&&/\d/.test(source[i]!))i++;
      push("number",source.slice(start,i));
      continue;
    }
    if (/[A-Za-z_@#]/.test(c)) {
      const start = i++;
      while (i < source.length && /[A-Za-z0-9_@$#]/.test(source[i]!)) i++;
      push("word", source.slice(start, i).toUpperCase(), source.slice(start, i));
      continue;
    }
    push("symbol", c);
    i++;
  }
  return tokens;
}

const blocked = new Set([
  "EXEC", "EXECUTE", "SP_EXECUTESQL", "OPENROWSET", "OPENDATASOURCE",
  "OPENQUERY", "BULK", "USE", "GRANT", "DENY", "REVOKE", "DBCC", "BACKUP",
  "RESTORE", "PROCEDURE", "PROC", "TRIGGER", "FUNCTION", "ASSEMBLY",
  "LOGIN", "EXTERNAL", "KILL", "SHUTDOWN", "MERGE",
]);
const types = new Set(["BIGINT", "INT", "SMALLINT", "TINYINT", "BIT", "DECIMAL", "NUMERIC",
  "MONEY", "SMALLMONEY", "FLOAT", "REAL", "DATE", "DATETIME", "DATETIME2",
  "DATETIMEOFFSET", "TIME", "CHAR", "VARCHAR", "NCHAR", "NVARCHAR", "BINARY",
  "VARBINARY", "UNIQUEIDENTIFIER", "XML", "ROWVERSION"]);

function shape(tokens:readonly Token[],i:number){
  const name=tokens[i]?.text??"";
  if(tokens[i]?.kind!=="word"||!types.has(name))return null;
  let next=i+1;
  const parameters:number[]=[];
  let max=false;
  if(tokens[next]?.text==="("){
    next++;
    if(tokens[next]?.text==="MAX"){max=true;next++;}
    else {
      while(tokens[next]?.kind==="number"&&parameters.length<2){
        const n=Number(tokens[next]!.text);
        if(!Number.isSafeInteger(n)||n<0||n>8000)return null;
        parameters.push(n);next++;
        if(tokens[next]?.text!==",")break;
        next++;
      }
    }
    if(tokens[next]?.text!==")"||(!max&&!parameters.length))return null;
    next++;
  }
  if(max&&!["VARCHAR","NVARCHAR","VARBINARY"].includes(name))return null;
  if(["DECIMAL","NUMERIC"].includes(name)&&parameters.length&&(parameters[0]!<1||parameters[0]!>38||(parameters[1]??0)>parameters[0]!))return null;
  if(["CHAR","VARCHAR","NCHAR","NVARCHAR","BINARY","VARBINARY"].includes(name)&&parameters.length&&(parameters.length!==1||parameters[0]!<1||parameters[0]!>(name.startsWith("N")?4000:8000)))return null;
  if(["DATETIME2","DATETIMEOFFSET","TIME"].includes(name)&&parameters.length&&(parameters.length!==1||parameters[0]!>7))return null;
  if(parameters.length&&!["DECIMAL","NUMERIC","CHAR","VARCHAR","NCHAR","NVARCHAR","BINARY","VARBINARY","DATETIME2","DATETIMEOFFSET","TIME","FLOAT"].includes(name))return null;
  if(name==="FLOAT"&&parameters.length&&(parameters.length!==1||parameters[0]!<1||parameters[0]!>53))return null;
  return {name,parameters,max,next};
}
function identifier(tokens:readonly Token[],i:number){
  const token=tokens[i];
  return !!token&&(token.kind==="word"&&!token.text.startsWith("@")&&!token.text.startsWith("#")||token.kind==="identifier");
}
function qualified(tokens:readonly Token[],i:number){
  if(!identifier(tokens,i))return -1;
  let next=i+1;
  if(tokens[next]?.text==="."){
    if(!identifier(tokens,next+1))return -1;
    next+=2;
  }
  return tokens[next]?.text==="."?-1:next;
}
function splitColumns(tokens:readonly Token[],start:number){
  if(tokens[start]?.text!=="(")return null;
  const parts:Token[][]=[];
  let depth=1,begin=start+1;
  for(let i=begin;i<tokens.length;i++){
    const token=tokens[i]!;
    if(token.kind!=="symbol")continue;
    if(token.text==="(")depth++;
    else if(token.text===")"){
      if(--depth===0){
        if(i===begin||i!==tokens.length-1)return null;
        parts.push(tokens.slice(begin,i));
        return parts.length<=1000?parts:null;
      }
    }else if(token.text===","&&depth===1){
      if(i===begin)return null;
      parts.push(tokens.slice(begin,i));begin=i+1;
      if(parts.length>1000)return null;
    }
  }
  return null;
}
function classify(tokens: readonly Token[]) {
  const words = tokens.map((t) => t.kind === "word" ? t.text : "");
  const has = (word: string) => words.includes(word);
  const head = words[0], second = words[1];
  const features = ["PRIMARY", "FOREIGN", "UNIQUE", "CHECK", "DEFAULT", "IDENTITY",
    "REFERENCES", "NULL", "ONLINE", "TRANSACTION"].filter(has);
  const declaredTypes = [...new Set(words.filter((w) => types.has(w)))].sort();
  const base={features,declaredTypes};
  if (words.some((w) => blocked.has(w) || w.startsWith("XP_") || w.startsWith("#"))||
      words.some(w=>["IF","WHILE","CURSOR","TRY","CATCH","GOTO","WAITFOR","RAISERROR","THROW","OUTPUT","OPENXML","OPENJSON","BULK"].includes(w)))
    return { kind: "unsupported", risk: "unknown", ...base, semantic:"unsupported",columns:[],references:0,transaction:"unknown" };
  let kind = "unknown", risk = "unknown", semantic="lexical-only";
  const columns:{type:string;parameters:number[];max:boolean;nullable:"yes"|"no"|"unspecified";constraints:string[]}[]=[];
  let references=0;
  if (head === "CREATE" && second === "TABLE") {
    kind="create-table";risk="schema-change";
    const next=qualified(tokens,2);
    const parts=next<0?null:splitColumns(tokens,next);
    if(parts){
      let valid=true;
      for(const part of parts){
        let pos=0;
        if(part[pos]?.text==="CONSTRAINT"){
          if(!identifier(part,1)){valid=false;break;}pos=2;
        }
        if(["PRIMARY","FOREIGN","UNIQUE","CHECK"].includes(part[pos]?.text??"")){
          const refs=part.filter(t=>t.kind==="word"&&t.text==="REFERENCES").length;
          references+=refs;continue;
        }
        if(!identifier(part,pos)){valid=false;break;}
        const type=shape(part,pos+1);
        if(!type){valid=false;break;}
        const tail=part.slice(type.next).map(t=>t.kind==="word"?t.text:"");
        const nullable=tail.some((x,i)=>x==="NOT"&&tail[i+1]==="NULL")?"no":tail.includes("NULL")?"yes":"unspecified";
        const constraints=["PRIMARY","UNIQUE","CHECK","DEFAULT","IDENTITY","REFERENCES"].filter(x=>tail.includes(x));
        references+=constraints.includes("REFERENCES")?1:0;
        columns.push({type:type.name,parameters:type.parameters,max:type.max,nullable,constraints});
      }
      if(valid&&columns.length)semantic="typed-column-projection";
      else {columns.length=0;references=0;}
    }
  } else if (head === "CREATE" && (second === "INDEX" || (second === "UNIQUE" && words[2] === "INDEX"))) {
    kind="create-index";risk="schema-change";
  } else if (head === "ALTER" && second === "TABLE") {
    kind = "alter-table";
    const next=qualified(tokens,2),verb=next>=0?words[next]:undefined;
    risk=verb==="ADD"?"schema-change":verb==="DROP"||verb==="ALTER"?"potentially-destructive":"unknown";
    if(next>=0&&verb==="ALTER"&&words[next+1]==="COLUMN"&&identifier(tokens,next+2)){
      const type=shape(tokens,next+3);
      if(type){
        const tail=words.slice(type.next),nullable=tail.join(" ")==="NOT NULL"?"no":tail.join(" ")==="NULL"?"yes":"unspecified";
        if(tail.length===0||nullable!=="unspecified"){
          columns.push({type:type.name,parameters:type.parameters,max:type.max,nullable,constraints:[]});
          semantic="typed-column-projection";
        }
      }
    }
  } else if ((head === "DROP" && ["TABLE", "INDEX"].includes(second ?? "")) ||
      (head === "TRUNCATE" && second === "TABLE")) {
    kind = head === "TRUNCATE" ? "truncate-table" : second === "TABLE" ? "drop-table" : "drop-index";
    risk = "potentially-destructive";
  } else if (["INSERT", "UPDATE", "DELETE"].includes(head ?? "")) {
    kind = head!.toLowerCase();risk = head === "INSERT" ? "data-change" : "potentially-destructive";
  } else if ((head === "BEGIN" && ["TRAN", "TRANSACTION"].includes(second ?? "")) ||
      head === "COMMIT" || head === "ROLLBACK") {
    kind = "transaction-control";
  }
  let transaction = "none";
  const sequence = words.join(" ");
  if (kind === "transaction-control") {
    transaction = /^(BEGIN TRAN|BEGIN TRANSACTION)$/.test(sequence) ? "begin" :
      /^(COMMIT|COMMIT TRAN|COMMIT TRANSACTION)$/.test(sequence) ? "commit" :
      /^(ROLLBACK|ROLLBACK TRAN|ROLLBACK TRANSACTION)$/.test(sequence) ? "rollback" : "unknown";
  } else if (words.some(word => ["BEGIN", "COMMIT", "ROLLBACK", "SAVE", "TRANSACTION", "IMPLICIT_TRANSACTIONS", "XACT_ABORT"].includes(word))) {
    transaction = "unknown";
  }
  return { kind, risk, ...base, semantic,columns,references,transaction };
}

export type SqlServerReference = {
  batch: number;
  statement: number;
  operation: "create" | "alter" | "drop" | "write" | "foreign-key" | "index";
  identity: readonly [string, string] | null;
};

/** Explicit two-part table names only. Do not infer default schema, case
 * folding, aliases, quoted-identifier session settings or cross-database scope. */
function collectReferences(tokens: readonly Token[], kind: string, batch: number,
  statement: number, emit: (reference: SqlServerReference) => void) {
  const words = tokens.map(t => t.kind === "word" ? t.text : "");
  const name = (index: number): readonly [string, string] | null => {
    if (!identifier(tokens,index) || tokens[index+1]?.text !== "." ||
        !identifier(tokens,index+2) || tokens[index+3]?.text === ".") return null;
    const a = tokens[index]?.identity, b = tokens[index+2]?.identity;
    if (!a || !b || a.length > 128 || b.length > 128) return null;
    return [a,b];
  };
  const add = (operation: SqlServerReference["operation"], index: number) =>
    emit({ batch, statement, operation, identity: name(index) });
  switch (kind) {
    case "create-table": add("create", 2); break;
    case "alter-table": add("alter", 2); break;
    case "drop-table": add("drop", words[2] === "IF" && words[3] === "EXISTS" ? 4 : 2); break;
    case "truncate-table": add("write", 2); break;
    case "insert": add("write", words[1] === "INTO" ? 2 : 1); break;
    case "update": add("write", 1); break;
    case "delete": add("write", words[1] === "FROM" ? 2 : 1); break;
    case "create-index": case "drop-index": {
      const index = words.indexOf("ON");
      add("index", index < 0 ? tokens.length : index + 1);
      break;
    }
  }
  if (kind === "create-table" || kind === "alter-table")
    for (const [i, word] of words.entries()) if (word === "REFERENCES") add("foreign-key", i+1);
}

/** Lexical risk hints only, not a grammar proof or an executable plan. */
export function inspectSqlServerStatic(sql: string, onReference?: (reference: SqlServerReference) => void) {
  return splitSqlServerBatches(sql).map((batch, batchIndex) => {
    const tokens = tokenize(sql.slice(batch.start, batch.end));
    const statements: ReturnType<typeof classify>[] = [];
    const append = (part: Token[]) => {
      const result = classify(part);
      statements.push(result);
      if (onReference) collectReferences(part, result.kind, batchIndex+1, statements.length, onReference);
    };
    let start = 0, depth = 0;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      if (t.kind !== "symbol") continue;
      if (t.text === "(") { if (++depth > 64) throw Error("TSQL_GROUP_LIMIT"); }
      else if (t.text === ")") { if (--depth < 0) throw Error("TSQL_UNBALANCED_GROUP"); }
      else if (t.text === ";" && depth === 0) {
        if (i > start) append(tokens.slice(start, i));
        start = i + 1;
      }
      if (statements.length > 10000) throw Error("TSQL_STATEMENT_LIMIT");
    }
    if (depth !== 0) throw Error("TSQL_UNBALANCED_GROUP");
    if (start < tokens.length) append(tokens.slice(start));
    return { ...batch, statements };
  });
}
