import { limits, orderMigrations } from "./migrations.js";
import type { LedgerEntry } from "./ledger.js";
export function parseLedger(input: unknown): LedgerEntry[] {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("INVALID_LEDGER");
  const row = input as Record<string, unknown>;
  if (
    Object.keys(row).length !== 2 ||
    row.schemaVersion !== 1 ||
    !Array.isArray(row.entries) ||
    row.entries.length > limits.files
  )
    throw new Error("INVALID_LEDGER");
  return row.entries.map((raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw new Error("INVALID_LEDGER_ENTRY");
    const entry = raw as Record<string, unknown>;
    if (
      Object.keys(entry).length !== 2 ||
      typeof entry.name !== "string" ||
      typeof entry.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)
    )
      throw new Error("INVALID_LEDGER_ENTRY");
    orderMigrations([entry.name]);
    return { name: entry.name, sha256: entry.sha256 };
  });
}
