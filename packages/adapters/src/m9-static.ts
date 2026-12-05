import { sqlServerDependencyCollector } from "./sqlserver-static-dependencies.js";
import { reviewSqlServerTransactions } from "../../core/src/sqlserver-transaction-review.js";
import { join } from "node:path";
import { realpath } from "node:fs/promises";
import { rootGuard } from "./runtime-journal-store.js";
import { checkedPath } from "./framework-analysis.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { inspectSqlServerStatic } from "../../core/src/sqlserver-static.js";
import { compareMongoMetadata } from "../../core/src/mongodb-metadata.js";
import { compareMongoDocumentAnalysis } from "../../core/src/mongodb-document-policy.js";
import { limits } from "../../core/src/migrations.js";
import { maxReviewSources } from "../../core/src/review-source-slots.js";
import type { FindingTarget } from "./finding-targets.js";

export async function reviewSqlServerBatches(root: string, file: string, onSources?: (targets: readonly FindingTarget[]) => void) {
  const guard = await rootGuard(root);
  const path = await checkedPath(guard.selected, file);
  const bytes = await readBounded(path, limits.bytes);
  const sql = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const collector = sqlServerDependencyCollector();
  const parsed = inspectSqlServerStatic(sql, ref => collector.capture(1, ref));
  const targets: FindingTarget[] = [];
  const sourceSha256 = hash(bytes);
  const batches = parsed.map((batch, i) => ({
    ordinal: i + 1,
    firstLine: batch.firstLine,
    statements: batch.statements.map(statement => {
      const sourceIndex=targets.length<maxReviewSources?targets.length:null;
      if(sourceIndex!==null)targets.push({relativePath:file,sha256:sourceSha256,bytes:bytes.length,line:statement.line,column:statement.column});
      return {...statement,sourceIndex};
    }),
    sha256: hash(sql.slice(batch.start, batch.end)),
  }));
  await guard.verify();
  if (await realpath(join(guard.selected, file)) !== path ||
      hash(await readBounded(await checkedPath(guard.selected, file), limits.bytes)) !== hash(bytes))
    throw Error("TSQL_SOURCE_CHANGED");
  await guard.verify();
  onSources?.(targets);
  return {
    kind: "sqlserver-batch-review",
    sourceSha256,
    batches,
    transactions: reviewSqlServerTransactions(parsed),
    dependencies: collector.review(),
    verdict: "INCONCLUSIVE",
    executable: false,
  };
}

export async function reviewMongoMetadata(root: string, before: string, after: string) {
  const guard = await rootGuard(root);
  const a = await readLocalJson(guard.selected, before, 1024 * 1024);
  const b = await readLocalJson(guard.selected, after, 1024 * 1024);
  const projection = (value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const r = value as Record<string, unknown>;
    return r.kind === "m9-source-capture" && r.engine === "mongodb" ? r.documentAnalysis : value;
  };
  const left = projection(a.value), right = projection(b.value);
  const isDocument = (value: unknown) => !!value && typeof value === "object" &&
    (value as Record<string, unknown>).kind === "mongodb-document-analysis";
  const report = isDocument(left) || isDocument(right)
    ? compareMongoDocumentAnalysis(left, right)
    : compareMongoMetadata(left, right);
  await guard.verify();
  if (!(await readLocalJson(guard.selected, before, 1024 * 1024)).bytes.equals(a.bytes) ||
      !(await readLocalJson(guard.selected, after, 1024 * 1024)).bytes.equals(b.bytes))
    throw Error("MONGO_METADATA_CHANGED");
  await guard.verify();
  return { ...report, beforeSha256: hash(a.bytes), afterSha256: hash(b.bytes) };
}

export async function reviewSqlServerCatalogs(root:string,before:string,after:string){
  const guard=await rootGuard(root);
  const a=await readLocalJson(guard.selected,before),b=await readLocalJson(guard.selected,after);
  const unwrap=(value:unknown)=>{
    if(!value||typeof value!=="object"||Array.isArray(value))return value;
    const r=value as Record<string,unknown>;
    return r.kind==="m9-source-capture"&&r.engine==="sqlserver"?r.snapshot:value;
  };
  const report=(await import("../../core/src/sqlserver-catalog.js")).compareSqlServerCatalogs(unwrap(a.value),unwrap(b.value));
  await guard.verify();
  if(!(await readLocalJson(guard.selected,before)).bytes.equals(a.bytes)||!(await readLocalJson(guard.selected,after)).bytes.equals(b.bytes))throw Error("TSQL_CATALOG_CHANGED");
  await guard.verify();
  return {...report,beforeSha256:hash(a.bytes),afterSha256:hash(b.bytes)};
}
