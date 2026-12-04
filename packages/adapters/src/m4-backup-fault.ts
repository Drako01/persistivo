import { createHash } from "node:crypto";
import type { CompiledCheck } from "../../core/src/relational-plan.js";
import {
  incompleteRestoreSql,
  parseBackupTransfer,
  type BackupFault,
  type BackupTransferEvidence,
} from "../../core/src/m4-backup-fault.js";

const digest = (b: Buffer) => createHash("sha256").update(b).digest("hex");
export function corruptArchive(bytes: Buffer) {
  if (!bytes.length) throw Error("M4_BACKUP_EMPTY");
  const changed = Buffer.from(bytes);
  changed[0] = changed[0]! ^ 1;
  return changed;
}
export function truncateArchive(bytes: Buffer) {
  if (bytes.length < 2) throw Error("M4_BACKUP_EMPTY");
  return Buffer.from(bytes.subarray(0, Math.floor(bytes.length / 2)));
}
export function observeBackupTransfer(
  bytes: Buffer,
  expected: string,
  limit: number,
  expectedBytes: number,
): BackupTransferEvidence {
  const observedSha256 = digest(bytes);
  return parseBackupTransfer({
    expectedSha256: expected,
    observedSha256,
    expectedBytes,
    observedBytes: bytes.length,
    limitBytes: limit,
    result:
      bytes.length === expectedBytes &&
      bytes.length <= limit &&
      observedSha256 === expected
        ? "PASS"
        : "FAIL",
  });
}
export function checkBackupTransfer(
  bytes: Buffer,
  expected: string,
  limit: number,
  expectedBytes?: number,
) {
  if (!bytes.length || bytes.length > limit)
    throw Error("M4_BACKUP_STORAGE_BUDGET");
  if (expectedBytes !== undefined && bytes.length !== expectedBytes)
    throw Error("M4_BACKUP_TRUNCATED");
  if (digest(bytes) !== expected) throw Error("M4_BACKUP_DIGEST_MISMATCH");
}
export function checkRestoreTarget(
  expected: string,
  observed: string,
  fault: BackupFault | undefined,
) {
  const reviewed =
    fault?.kind === "target-mismatch"
      ? (expected[0] === "0" ? "1" : "0") + expected.slice(1)
      : expected;
  if (reviewed !== observed) throw Error("M4_RESTORE_TARGET_MISMATCH");
}
export async function injectIncompleteRestore(
  fault: BackupFault | undefined,
  engine: Parameters<typeof incompleteRestoreSql>[1],
  query: (sql: string) => Promise<string>,
  active: () => Promise<void>,
) {
  if (fault?.kind !== "restore-incomplete") return;
  const sql = incompleteRestoreSql(fault, engine);
  await active();
  if ((await query(sql.count)).trim() !== "1")
    throw Error("M4_FAULT_ROW_NOT_UNIQUE");
  await active();
  await query(sql.remove);
  await active();
  if ((await query(sql.count)).trim() !== "0")
    throw Error("M4_FAULT_NOT_OBSERVED");
}
export function knownBackupFault(error: unknown) {
  return (
    error instanceof Error &&
    [
      "M4_BACKUP_STORAGE_BUDGET",
      "M4_BACKUP_TRUNCATED",
      "M4_BACKUP_DIGEST_MISMATCH",
      "M4_RESTORE_TARGET_MISMATCH",
    ].includes(error.message)
  );
}

// A proven snapshot or invariant mismatch already rejects the restore. Do not
// let a subsequent undefined aggregate (e.g. SUM over an empty table) erase it.
export async function restoredInvariantsMatch(
  snapshotMatches: boolean,
  checks: readonly CompiledCheck[],
  observe: (check: CompiledCheck) => Promise<number | null>,
): Promise<boolean> {
  if (!snapshotMatches) return false;
  for (const check of checks) {
    const actual = await observe(check);
    if (actual === null || !Number.isSafeInteger(actual))
      throw Error("SERVER_RESTORE_INVARIANT_UNKNOWN");
    if (actual !== check.expected) return false;
  }
  return true;
}
