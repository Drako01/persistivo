import type { catalogSummary, ledgerSummary, schemaSummary } from "../../adapters/src/metadata-analysis.js";
import type { MessageKey } from "./i18n.js";
export type Metadata =
  | {kind:"catalog";data:Awaited<ReturnType<typeof catalogSummary>>}
  | {kind:"compare";data:Awaited<ReturnType<typeof schemaSummary>>}
  | {kind:"ledger";data:Awaited<ReturnType<typeof ledgerSummary>>};
export type Metric={label:MessageKey;value:number|string|boolean};
const metric=(label:MessageKey,value:Metric["value"]):Metric=>({label,value});
const digest=(value:string)=>/^[a-f0-9]{64}$/.test(value)?value:"—";
const count=(value:number|undefined)=>Number.isSafeInteger(value)&&value!>=0?value!:0;
const ledgerCodes=[
  ["DUPLICATE_LOCAL","duplicateLocal"],["DUPLICATE_LEDGER","duplicateLedger"],["CHECKSUM_CHANGED","checksumChanged"],
  ["MISSING_LOCAL","missingLocal"],["NOT_LISTED_AS_APPLIED","notApplied"],["REORDERED","reordered"]
] as const;
// No arbitrary keys, free text, schema names, ledger filenames or SQL appear here.
export function presentMetadata(metadata:Metadata):Metric[]{
  if(metadata.kind==="catalog"){
    const d=metadata.data;
    return [metric("versionLabel",/^\d{1,2}(?:\.\d{1,3}){0,2}$/.test(d.version)?d.version:"—"),
      metric("inputDigest",digest(d.inputSha256)),metric("normalizedDigest",digest(d.normalizedSha256)),
      ...(["tables","columns","constraints","indexes","dependencies","unresolved"] as const).map(key=>metric(key,count(d[key]))),
      metric("cycles",count(d.cycleOrBlocked))];
  }
  if(metadata.kind==="compare"){
    const d=metadata.data;return [metric("beforeDigest",digest(d.beforeSha256)),metric("afterDigest",digest(d.afterSha256)),metric("comparable",d.comparable===true),
      metric("changedMetadata",count(d.counts["metadata-changed"])),metric("onlyBefore",count(d.counts["only-before"])),metric("onlyAfter",count(d.counts["only-after"]))];
  }
  return [metric("ledgerDigest",digest(metadata.data.ledgerSha256)),...ledgerCodes.map(([code,label])=>metric(label,count(metadata.data.counts[code])))];
}
