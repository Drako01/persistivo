import { lstat, mkdir, opendir, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { evidenceDigest, importM5Report } from "../../core/src/m5-evidence.js";
import { reviewM5RelationalRun } from "./m5-evidence-review.js";
import { readM5RemovalSelection } from "./m5-selection.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";

const maxFiles = 100,
  maxBytes = 16 * 1024 * 1024,
  reportLimit = 262144;
const archivePattern = /^m5-report-([a-f0-9]{64})\.json$/;
const archiveName = (digest: string) => "m5-report-" + sha256(digest) + ".json";

async function scanM5History(root: string, filter?: string, ownsLock = false) {
  if (filter !== undefined && !/^[a-f0-9]{1,64}$/.test(filter))
    throw Error("M5_INVALID_FILTER");
  const guard = await rootGuard(root);
  const projectSha256 = hash(guard.selected);
  const rows = [];
  let totalBytes = 0,
    count = 0,
    scanned = 0,
    partial = false;
  for await (const entry of await opendir(guard.selected)) {
    if (++scanned > 10000) {
      partial = true;
      break;
    }
    if (
      entry.name === ".persistivo-m5-archive-lock" ||
      /^\.persistivo-runtime-[a-f0-9]{32}\.tmp$/.test(entry.name)
    ) {
      if (entry.name !== ".persistivo-m5-archive-lock" || !ownsLock)
        partial = true;
      continue;
    }
    const match = archivePattern.exec(entry.name);
    if (!match) continue;
    if (++count > maxFiles) {
      partial = true;
      break;
    }
    const digest = match[1]!;
    await guard.verify();
    try {
      if (!entry.isFile() || entry.isSymbolicLink())
        throw Error("M5_ARCHIVE_UNSAFE");
      const stat = await lstat(join(guard.selected, entry.name), {
        bigint: true,
      });
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        stat.nlink !== 1n ||
        stat.size > BigInt(reportLimit)
      )
        throw Error("M5_ARCHIVE_UNSAFE");
      totalBytes += Number(stat.size);
      if (totalBytes > maxBytes) {
        partial = true;
        break;
      }
      const raw = await readLocalJson(guard.selected, entry.name, reportLimit);
      const after = await lstat(join(guard.selected, entry.name), {
        bigint: true,
      });
      if (
        after.dev !== stat.dev ||
        after.ino !== stat.ino ||
        after.nlink !== 1n ||
        after.ctimeNs !== stat.ctimeNs ||
        after.mtimeNs !== stat.mtimeNs
      )
        throw Error("M5_ARCHIVE_CHANGED");
      const e = importM5Report(raw.value);
      if (
        e.sha256 !== digest ||
        e.report.projectSha256 !== projectSha256 ||
        raw.bytes.length !== Number(stat.size)
      )
        throw Error("M5_ARCHIVE_MISMATCH");
      if (
        !filter ||
        digest.startsWith(filter) ||
        e.report.runId.startsWith(filter)
      )
        rows.push({
          digest,
          runId: e.report.runId,
          engine: e.report.engine,
          outcome: e.report.outcome,
          cleanup: e.report.cleanup,
          status: "VALID",
          bytes: raw.bytes.length,
        });
    } catch {
      partial = true;
      if (!filter || digest.startsWith(filter))
        rows.push({
          digest,
          runId: null,
          engine: null,
          outcome: "INCONCLUSIVE",
          cleanup: "UNKNOWN",
          status: "CORRUPT",
          bytes: null,
        });
    }
  }
  await guard.verify();
  rows.sort((a, b) => a.digest.localeCompare(b.digest));
  return {
    kind: "m5-history",
    projectSha256,
    rows,
    count,
    totalBytes,
    partial,
    limits: { maxFiles, maxBytes, reportLimit },
    automaticDeletion: false as const,
    provenance: "local-unverified" as const,
    release: "INCONCLUSIVE" as const,
  };
}

export async function m5History(root: string, filter?: string) {
  return scanM5History(root, filter);
}

export async function previewM5Archive(root: string, input: unknown) {
  const guard = await rootGuard(root),
    e = importM5Report(input);
  if (e.report.projectSha256 !== hash(guard.selected))
    throw Error("M5_PROJECT_MISMATCH");
  const bytes = JSON.stringify({ report: e.report, sha256: e.sha256 }) + "\n";
  if (Buffer.byteLength(bytes) > reportLimit) throw Error("M5_ARCHIVE_LIMIT");
  const details = {
    kind: "m5-redacted-archive",
    projectSha256: e.report.projectSha256,
    reportSha256: e.sha256,
    filename: archiveName(e.sha256),
    bytes: Buffer.byteLength(bytes),
    provenance: "external-unverified" as const,
  };
  await guard.verify();
  return {
    ...details,
    approvalSha256: evidenceDigest(details),
    saved: false as const,
  };
}

// Share the same lock across writers and explicitly approved removal.
async function withArchiveLock<T>(
  root: string,
  action: (
    guard: Awaited<ReturnType<typeof rootGuard>>,
    verifyLock: () => Promise<void>,
  ) => Promise<T>,
) {
  const guard = await rootGuard(root);
  const lock = join(guard.selected, ".persistivo-m5-archive-lock");
  await guard.verify();
  await mkdir(lock, { mode: 0o700 });
  const identity = await lstat(lock, { bigint: true });
  const verifyLock = async () => {
    await guard.verify();
    const s = await lstat(lock, { bigint: true });
    if (
      !s.isDirectory() ||
      s.isSymbolicLink() ||
      s.dev !== identity.dev ||
      s.ino !== identity.ino ||
      s.ino === 0n
    )
      throw Error("M5_ARCHIVE_LOCK_CHANGED");
  };
  try {
    await verifyLock();
    return await action(guard, verifyLock);
  } finally {
    await verifyLock();
    await rmdir(lock);
    await guard.verify();
  }
}
export async function storeM5Archive(
  root: string,
  input: unknown,
  approval: string,
  current: () => boolean = () => true,
) {
  const e = importM5Report(input),
    preview = await previewM5Archive(root, input);
  if (preview.approvalSha256 !== sha256(approval) || !current())
    throw Error("M5_ARCHIVE_APPROVAL_REQUIRED");
  return withArchiveLock(root, async (guard, verifyLock) => {
    const history = await scanM5History(guard.selected, undefined, true);
    if (
      history.partial ||
      history.count >= maxFiles ||
      history.totalBytes + preview.bytes > maxBytes
    )
      throw Error("M5_ARCHIVE_RETENTION_BLOCKED");
    await verifyLock();
    if (!current()) throw Error("M5_ARCHIVE_CANCELLED");
    const bytes = JSON.stringify({ report: e.report, sha256: e.sha256 }) + "\n";
    const archiveSha256 = await publishRuntimeArtifact(
      guard.selected,
      preview.filename,
      bytes,
    );
    await verifyLock();
    return { ...preview, saved: true as const, archiveSha256 };
  });
}
async function prepareRemoval(root: string, runId: string, selection = false) {
  const guard = await rootGuard(root);
  const e = selection
    ? await readM5RemovalSelection(guard.selected, runId)
    : await reviewM5RelationalRun(guard.selected, runId);
  if (
    !selection &&
    (e.report.executionStatus !== "COMPLETED" ||
      e.report.cleanup !== "CLEANED" ||
      e.report.recovery !== "VERIFIED")
  )
    throw Error("M5_ARCHIVE_PROTECTED");
  const filename = archiveName(e.sha256),
    path = join(guard.selected, filename);
  const stat = await lstat(path, { bigint: true });
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1n ||
    stat.ino === 0n
  )
    throw Error("M5_ARCHIVE_UNSAFE");
  const raw = await readLocalJson(guard.selected, filename, reportLimit);
  if (!raw.bytes.equals(Buffer.from(JSON.stringify(e) + "\n")))
    throw Error("M5_ARCHIVE_CHANGED");
  const details = {
    kind: "m5-remove-redacted-archive",
    projectSha256: e.report.projectSha256,
    reportSha256: e.sha256,
    archiveSha256: hash(raw.bytes),
    filename,
    bytes: raw.bytes.length,
  };
  await guard.verify();
  return {
    guard,
    path,
    stat,
    details,
    approvalSha256: evidenceDigest(details),
  };
}
export async function previewM5ArchiveRemoval(
  root: string,
  runId: string,
  selection = false,
) {
  const p = await prepareRemoval(root, runId, selection);
  return {
    ...p.details,
    approvalSha256: p.approvalSha256,
    deleted: false,
    originalPreserved: true,
    automaticDeletion: false,
  };
}
export async function removeM5Archive(
  root: string,
  runId: string,
  approved: string,
  current: () => boolean = () => true,
  selection = false,
) {
  sha256(approved);
  if (!current()) throw Error("M5_ARCHIVE_CANCELLED");
  return withArchiveLock(root, async (_, verifyLock) => {
    const a = await prepareRemoval(root, runId, selection),
      b = await prepareRemoval(root, runId, selection);
    if (
      a.approvalSha256 !== approved ||
      b.approvalSha256 !== approved ||
      a.stat.dev !== b.stat.dev ||
      a.stat.ino !== b.stat.ino ||
      a.stat.ctimeNs !== b.stat.ctimeNs
    )
      throw Error("M5_ARCHIVE_APPROVAL");
    await verifyLock();
    const last = await lstat(a.path, { bigint: true });
    if (
      !last.isFile() ||
      last.isSymbolicLink() ||
      last.nlink !== 1n ||
      last.dev !== a.stat.dev ||
      last.ino !== a.stat.ino ||
      last.ctimeNs !== a.stat.ctimeNs ||
      last.size !== a.stat.size ||
      !current()
    )
      throw Error("M5_ARCHIVE_CHANGED");
    await unlink(a.path);
    await a.guard.verify();
    return {
      ...a.details,
      approvalSha256: approved,
      deleted: true,
      originalPreserved: true,
      automaticDeletion: false,
    };
  });
}
