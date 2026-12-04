import { exactRecord } from "./rehearsal-contract.js";

export type BackupFault =
  | { kind: "archive-corruption" | "archive-truncation" | "storage-budget" | "target-mismatch" }
  | { kind: "restore-incomplete"; table: string; key: string; value: number };

export function parseBackupFault(input: unknown): BackupFault {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("M4_BACKUP_FAULT_SHAPE");
  const kind = (input as Record<string,unknown>).kind;
  if (kind === "restore-incomplete") {
    const r=exactRecord(input,["kind","table","key","value"]);
    const identifier=(v:unknown):v is string=>typeof v==="string" && /^[a-z][a-z0-9_]{0,39}$/.test(v) && !/^(sqlite_|persistivo_)/.test(v);
    if(!identifier(r.table)||!identifier(r.key)||typeof r.value!=="number"||!Number.isSafeInteger(r.value)||Math.abs(r.value)>999999999) throw Error("M4_BACKUP_FAULT_SHAPE");
    return {kind,table:r.table,key:r.key,value:r.value};
  }
  exactRecord(input,["kind"]);
  if(kind!=="archive-corruption"&&kind!=="archive-truncation"&&kind!=="storage-budget"&&kind!=="target-mismatch")throw Error("M4_BACKUP_FAULT_SHAPE");
  return {kind};
}

export function incompleteRestoreSql(fault: Extract<BackupFault,{kind:"restore-incomplete"}>,engine:"sqlite"|"mysql"|"mariadb"|"postgresql") {
  const checked=parseBackupFault(fault);
  if(checked.kind!=="restore-incomplete")throw Error("M4_BACKUP_FAULT_SHAPE");
  const quote=(v:string)=>engine==="mysql"||engine==="mariadb"?String.fromCharCode(96)+v+String.fromCharCode(96):'"'+v+'"';
  const table=(engine==="postgresql"?'"persistivo_workspace".':"")+quote(checked.table);
  const where=" FROM "+table+" WHERE "+quote(checked.key)+"="+checked.value;
  return {count:"SELECT COUNT(*)"+where,remove:"DELETE"+where};
}
