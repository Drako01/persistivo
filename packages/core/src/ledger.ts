import { orderMigrations, limits } from "./migrations.js";
export type LedgerEntry = { name: string; sha256: string };
export type LedgerFinding = {
  code:
    | "DUPLICATE_LOCAL"
    | "DUPLICATE_LEDGER"
    | "CHECKSUM_CHANGED"
    | "MISSING_LOCAL"
    | "NOT_LISTED_AS_APPLIED"
    | "REORDERED";
  name: string;
};
function validate(entries: readonly LedgerEntry[]) {
  if (entries.length > limits.files) throw new Error("LEDGER_LIMIT");
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry.name !== "string" ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)
    )
      throw new Error("INVALID_LEDGER_ENTRY");
    orderMigrations([entry.name]);
  }
}
export function compareLedger(
  local: readonly LedgerEntry[],
  applied: readonly LedgerEntry[],
) {
  validate(local);
  validate(applied);
  const findings: LedgerFinding[] = [];
  function collect(
    entries: readonly LedgerEntry[],
    code: "DUPLICATE_LOCAL" | "DUPLICATE_LEDGER",
  ) {
    const map = new Map<string, LedgerEntry>();
    for (const e of entries) {
      if (map.has(e.name)) findings.push({ code, name: e.name });
      else map.set(e.name, e);
    }
    return map;
  }
  const left = collect(local, "DUPLICATE_LOCAL"),
    right = collect(applied, "DUPLICATE_LEDGER");
  const ordered = orderMigrations([...left.keys()]),
    ledgerOrder = orderMigrations([...right.keys()]);
  for (const e of ledgerOrder.files)
    if (ledgerOrder.duplicates.includes(e.ordinal))
      findings.push({ code: "DUPLICATE_LEDGER", name: e.name });
  for (const e of ordered.files) {
    if (ordered.duplicates.includes(e.ordinal))
      findings.push({ code: "DUPLICATE_LOCAL", name: e.name });
    const other = right.get(e.name);
    if (!other) findings.push({ code: "NOT_LISTED_AS_APPLIED", name: e.name });
    else if (other.sha256 !== left.get(e.name)!.sha256)
      findings.push({ code: "CHECKSUM_CHANGED", name: e.name });
  }
  for (const e of right.values())
    if (!left.has(e.name))
      findings.push({ code: "MISSING_LOCAL", name: e.name });
  const positions = new Map(ordered.files.map((e, i) => [e.name, i]));
  let last = -1;
  for (const e of right.values()) {
    const pos = positions.get(e.name);
    if (pos === undefined) continue;
    if (pos < last) findings.push({ code: "REORDERED", name: e.name });
    last = Math.max(last, pos);
  }
  return {
    provenance: "declared-ledger" as const,
    findings,
    localGaps: ordered.gaps,
    ledgerGaps: ledgerOrder.gaps,
    verdict: "INCONCLUSIVE" as const,
    writes: false as const,
  };
}
