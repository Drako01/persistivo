import { lstat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { journalSummary } from "./journal-analysis.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import { hash } from "./runtime-preflight.js";
// Only independently reproducible redacted review exports are eligible.
// Never delete a runtime journal, SQL file, source journal, or database resource.
export async function prepareArchiveRemoval(root: string, source: string) {
  const guard = await rootGuard(root),
    review = await journalSummary(guard.selected, source);
  if (
    review.interrupted ||
    review.residual ||
    review.resourceUncertain ||
    review.pendingStatement !== null ||
    !review.claimedCleanup ||
    review.terminalOutcome !== "completed"
  )
    throw Error("ARCHIVE_REVIEW_PROTECTED");
  const name = "journal-review-" + review.inputSha256 + ".json",
    path = join(guard.selected, name);
  const stat = await lstat(path, { bigint: true });
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1n)
    throw Error("ARCHIVE_REVIEW_UNSAFE");
  const raw = await readLocalJson(guard.selected, name, 65536),
    expected = JSON.stringify(review, null, 2) + "\n";
  if (!raw.bytes.equals(Buffer.from(expected, "utf8")))
    throw Error("ARCHIVE_REVIEW_CHANGED");
  await guard.verify();
  const details = {
    schemaVersion: 1,
    kind: "remove-redacted-review-only",
    inputSha256: review.inputSha256,
    archiveSha256: hash(raw.bytes),
    bytes: raw.bytes.length,
  };
  const approvalSha256 = hash(JSON.stringify(details));
  return { guard, stat, path, name, details, approvalSha256 };
}
export async function previewArchiveRemoval(root: string, source: string) {
  const p = await prepareArchiveRemoval(root, source);
  return {
    ...p.details,
    approvalSha256: p.approvalSha256,
    deleted: false,
    originalPreserved: true,
    automaticDeletion: false,
    verdict: "BLOCKED" as const,
  };
}
export async function removeReviewArchive(
  root: string,
  source: string,
  approved: string,
  current: () => boolean = () => true,
) {
  sha256(approved);
  if (!current()) throw Error("ARCHIVE_APPROVAL_CANCELLED");
  const first = await prepareArchiveRemoval(root, source);
  if (first.approvalSha256 !== approved)
    throw Error("ARCHIVE_APPROVAL_MISMATCH");
  const second = await prepareArchiveRemoval(root, source);
  if (
    second.approvalSha256 !== approved ||
    first.stat.ino === 0n ||
    first.stat.dev !== second.stat.dev ||
    first.stat.ino !== second.stat.ino ||
    first.stat.ctimeNs !== second.stat.ctimeNs
  )
    throw Error("ARCHIVE_REVIEW_CHANGED");
  await first.guard.verify();
  await second.guard.verify();
  const last = await lstat(first.path, { bigint: true });
  if (
    !last.isFile() ||
    last.isSymbolicLink() ||
    last.nlink !== 1n ||
    last.dev !== first.stat.dev ||
    last.ino !== first.stat.ino ||
    last.ctimeNs !== first.stat.ctimeNs ||
    last.size !== first.stat.size
  )
    throw Error("ARCHIVE_REVIEW_CHANGED");
  // Trusted non-hostile local directory only; no claim of adversarial TOCTOU protection.
  if (!current()) throw Error("ARCHIVE_APPROVAL_CANCELLED");
  await unlink(first.path);
  await first.guard.verify();
  return {
    ...first.details,
    approvalSha256: approved,
    deleted: true,
    originalPreserved: true,
    automaticDeletion: false,
    verdict: "BLOCKED" as const,
  };
}
