import { lstat, mkdir, opendir, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { evidenceDigest, importM5Report } from "../../core/src/m5-evidence.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";

const maxFiles = 100, maxBytes = 16 * 1024 * 1024, reportLimit = 262144;
const archivePattern = /^m5-report-([a-f0-9]{64})\.json$/;
const archiveName = (digest: string) => "m5-report-" + sha256(digest) + ".json";

export async function m5History(root: string, filter?: string) {
  if (filter !== undefined && !/^[a-f0-9]{1,64}$/.test(filter)) throw Error("M5_INVALID_FILTER");
  const guard = await rootGuard(root);
  const projectSha256 = hash(guard.selected);
  const rows = [];
  let totalBytes = 0, count = 0, scanned = 0, partial = false;
  for await (const entry of await opendir(guard.selected)) {
    if (++scanned > 10000) { partial = true; break; }
    const match = archivePattern.exec(entry.name);
    if (!match) continue;
    if (++count > maxFiles) { partial = true; break; }
    const digest = match[1]!;
    await guard.verify();
    try {
      if (!entry.isFile() || entry.isSymbolicLink()) throw Error("M5_ARCHIVE_UNSAFE");
      const stat = await lstat(join(guard.selected, entry.name), {bigint: true});
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1n || stat.size > BigInt(reportLimit)) throw Error("M5_ARCHIVE_UNSAFE");
      totalBytes += Number(stat.size);
      if (totalBytes > maxBytes) { partial = true; break; }
      const raw = await readLocalJson(guard.selected, entry.name, reportLimit);
      const e = importM5Report(raw.value);
      if (e.sha256 !== digest || e.report.projectSha256 !== projectSha256 || raw.bytes.length !== Number(stat.size)) throw Error("M5_ARCHIVE_MISMATCH");
      if (!filter || digest.startsWith(filter) || e.report.runId.startsWith(filter))
        rows.push({digest,runId:e.report.runId,engine:e.report.engine,outcome:e.report.outcome,cleanup:e.report.cleanup,status:"VALID",bytes:raw.bytes.length});
    } catch {
      partial = true;
      if (!filter || digest.startsWith(filter)) rows.push({digest,runId:null,engine:null,outcome:"INCONCLUSIVE",cleanup:"UNKNOWN",status:"CORRUPT",bytes:null});
    }
  }
  await guard.verify();
  rows.sort((a,b)=>a.digest.localeCompare(b.digest));
  return {kind:"m5-history",projectSha256,rows,count,totalBytes,partial,limits:{maxFiles,maxBytes,reportLimit},automaticDeletion:false as const,provenance:"local-unverified" as const,release:"INCONCLUSIVE" as const};
}

export async function previewM5Archive(root: string, input: unknown) {
  const guard = await rootGuard(root), e = importM5Report(input);
  if (e.report.projectSha256 !== hash(guard.selected)) throw Error("M5_PROJECT_MISMATCH");
  const bytes = JSON.stringify({report:e.report,sha256:e.sha256}) + "\n";
  if (Buffer.byteLength(bytes) > reportLimit) throw Error("M5_ARCHIVE_LIMIT");
  const details = {kind:"m5-redacted-archive",projectSha256:e.report.projectSha256,reportSha256:e.sha256,filename:archiveName(e.sha256),bytes:Buffer.byteLength(bytes),provenance:"external-unverified" as const};
  await guard.verify();
  return {...details,approvalSha256:evidenceDigest(details),saved:false as const};
}

// A crash leaves the lock and all original evidence intact. No stale-lock auto removal.
export async function storeM5Archive(root: string, input: unknown, approval: string, current:()=>boolean=()=>true) {
  const guard = await rootGuard(root), e = importM5Report(input);
  const preview = await previewM5Archive(guard.selected,input);
  if (preview.approvalSha256 !== sha256(approval) || !current()) throw Error("M5_ARCHIVE_APPROVAL_REQUIRED");
  const lock = join(guard.selected,".persistivo-m5-archive-lock");
  await guard.verify();
  await mkdir(lock,{mode:0o700});
  const identity = await lstat(lock,{bigint:true});
  const verifyLock = async()=>{
    await guard.verify();
    const s = await lstat(lock,{bigint:true});
    if (!s.isDirectory() || s.isSymbolicLink() || s.dev !== identity.dev || s.ino !== identity.ino || s.ino === 0n) throw Error("M5_ARCHIVE_LOCK_CHANGED");
  };
  try {
    await verifyLock();
    const history = await m5History(guard.selected);
    if (history.partial || history.count >= maxFiles || history.totalBytes + preview.bytes > maxBytes) throw Error("M5_ARCHIVE_RETENTION_BLOCKED");
    if (!current()) throw Error("M5_ARCHIVE_CANCELLED");
    await verifyLock();
    const bytes = JSON.stringify({report:e.report,sha256:e.sha256}) + "\n";
    if (!current()) throw Error("M5_ARCHIVE_CANCELLED");
    const archiveSha256 = await publishRuntimeArtifact(guard.selected,preview.filename,bytes);
    await verifyLock();
    return {...preview,saved:true as const,archiveSha256};
  } finally {
    await verifyLock();
    await rmdir(lock);
    await guard.verify();
  }
}
