import { lstat, opendir, mkdir, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { hash } from "./runtime-preflight.js";
import { readBounded } from "./local-file.js";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import {
  evidenceDigest,
  formatM5Report,
  importM5Report,
} from "../../core/src/m5-evidence.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import { reviewM5RelationalRun } from "./m5-evidence-review.js";
import { readM5RemovalSelection } from "./m5-selection.js";

type Format = "markdown" | "junit";
const pattern = /^m5-export-([a-f0-9]{64})\.(md|xml)$/;
const maxBytes = 262144;
async function prepare(root: string, input: unknown, format: Format) {
  const guard = await rootGuard(root),
    e = importM5Report(input);
  if (e.report.projectSha256 !== hash(guard.selected))
    throw Error("M5_PROJECT_MISMATCH");
  if (format !== "markdown" && format !== "junit")
    throw Error("M5_EXPORT_FORMAT");
  const bytes = formatM5Report({ report: e.report, sha256: e.sha256 }, format);
  if (Buffer.byteLength(bytes) > maxBytes) throw Error("M5_EXPORT_LIMIT");
  const digest = hash(bytes),
    name = "m5-export-" + digest + (format === "markdown" ? ".md" : ".xml");
  const details = {
    kind: "m5-redacted-export",
    format,
    projectSha256: e.report.projectSha256,
    reportSha256: e.sha256,
    outputSha256: digest,
    filename: name,
    bytes: Buffer.byteLength(bytes),
  };
  await guard.verify();
  return { guard, bytes, details, approvalSha256: evidenceDigest(details) };
}
export async function previewM5Export(
  root: string,
  input: unknown,
  format: Format,
) {
  const p = await prepare(root, input, format);
  return {
    ...p.details,
    approvalSha256: p.approvalSha256,
    saved: false as const,
  };
}
async function withExportLock<T>(
  root: string,
  action: (verifyLock: () => Promise<void>) => Promise<T>,
) {
  const guard = await rootGuard(root),
    lock = join(guard.selected, ".persistivo-m5-export-lock");
  await guard.verify();
  await mkdir(lock, { mode: 0o700 });
  const identity = await lstat(lock, { bigint: true });
  const verifyLock = async () => {
    await guard.verify();
    const now = await lstat(lock, { bigint: true });
    if (
      !now.isDirectory() ||
      now.isSymbolicLink() ||
      now.ino === 0n ||
      now.dev !== identity.dev ||
      now.ino !== identity.ino
    )
      throw Error("M5_EXPORT_LOCK_CHANGED");
  };
  try {
    await verifyLock();
    return await action(verifyLock);
  } finally {
    await verifyLock();
    await rmdir(lock);
    await guard.verify();
  }
}
export async function storeM5Export(
  root: string,
  input: unknown,
  format: Format,
  approved: string,
  current: () => boolean = () => true,
) {
  const p = await prepare(root, input, format);
  if (p.approvalSha256 !== sha256(approved) || !current())
    throw Error("M5_EXPORT_APPROVAL");
  return withExportLock(p.guard.selected, async (verifyLock) => {
    let scanned = 0,
      count = 0,
      bytes = 0;
    for await (const item of await opendir(p.guard.selected)) {
      if (++scanned > 10000) throw Error("M5_EXPORT_LIMIT");
      const match = pattern.exec(item.name);
      if (!match) continue;
      if (++count >= 100 || !item.isFile() || item.isSymbolicLink())
        throw Error("M5_EXPORT_RETENTION_BLOCKED");
      const stat = await lstat(join(p.guard.selected, item.name), {
        bigint: true,
      });
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        stat.nlink !== 1n ||
        stat.size > BigInt(maxBytes)
      )
        throw Error("M5_EXPORT_RETENTION_BLOCKED");
      const content = await readBounded(
        join(p.guard.selected, item.name),
        maxBytes,
      );
      if (hash(content) !== match[1])
        throw Error("M5_EXPORT_RETENTION_BLOCKED");
      bytes += content.length;
      if (bytes + p.details.bytes > 16 * 1024 * 1024)
        throw Error("M5_EXPORT_RETENTION_BLOCKED");
    }
    await p.guard.verify();
    await verifyLock();
    if (!current()) throw Error("M5_EXPORT_CANCELLED");
    await publishRuntimeArtifact(p.guard.selected, p.details.filename, p.bytes);
    await verifyLock();
    return { ...p.details, approvalSha256: approved, saved: true as const };
  });
}
// Only reproducible redacted relational exports, never original journals or database resources.
async function prepareRemoval(
  root: string,
  runId: string,
  format: Format,
  selection = false,
) {
  const report = selection
    ? await readM5RemovalSelection(root, runId)
    : await reviewM5RelationalRun(root, runId);
  if (
    !selection &&
    (report.report.executionStatus !== "COMPLETED" ||
      report.report.cleanup !== "CLEANED" ||
      report.report.recovery !== "VERIFIED")
  )
    throw Error("M5_EXPORT_PROTECTED");
  const p = await prepare(root, report, format),
    path = join(p.guard.selected, p.details.filename);
  const stat = await lstat(path, { bigint: true });
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1n ||
    stat.ino === 0n
  )
    throw Error("M5_EXPORT_UNSAFE");
  const bytes = await readBounded(path, maxBytes);
  if (!bytes.equals(Buffer.from(p.bytes, "utf8")))
    throw Error("M5_EXPORT_CHANGED");
  const details = {
    kind: "m5-remove-redacted-export",
    reportSha256: report.sha256,
    outputSha256: p.details.outputSha256,
    filename: p.details.filename,
    bytes: bytes.length,
  };
  await p.guard.verify();
  return {
    guard: p.guard,
    path,
    stat,
    details,
    approvalSha256: evidenceDigest(details),
  };
}
export async function previewM5ExportRemoval(
  root: string,
  runId: string,
  format: Format,
  selection = false,
) {
  const p = await prepareRemoval(root, runId, format, selection);
  return {
    ...p.details,
    approvalSha256: p.approvalSha256,
    deleted: false,
    originalPreserved: true,
  };
}
export async function removeM5Export(
  root: string,
  runId: string,
  format: Format,
  approved: string,
  current: () => boolean = () => true,
  selection = false,
) {
  sha256(approved);
  if (!current()) throw Error("M5_EXPORT_CANCELLED");
  return withExportLock(root, async (verifyLock) => {
    const a = await prepareRemoval(root, runId, format, selection),
      b = await prepareRemoval(root, runId, format, selection);
    if (
      a.approvalSha256 !== approved ||
      b.approvalSha256 !== approved ||
      a.stat.dev !== b.stat.dev ||
      a.stat.ino !== b.stat.ino ||
      a.stat.ctimeNs !== b.stat.ctimeNs
    )
      throw Error("M5_EXPORT_APPROVAL");
    await a.guard.verify();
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
      throw Error("M5_EXPORT_CHANGED");
    await unlink(a.path);
    await a.guard.verify();
    return {
      ...a.details,
      approvalSha256: approved,
      deleted: true,
      originalPreserved: true,
    };
  });
}
