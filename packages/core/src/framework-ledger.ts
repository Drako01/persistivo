import type {
  FrameworkManifest,
  FrameworkLedger,
} from "./framework-manifest.js";
export const frameworkLedgerCodes = [
  "DUPLICATE",
  "MISSING_LOCAL",
  "NOT_APPLIED",
  "NOT_LISTED",
  "CHECKSUM_CHANGED",
  "CHECKSUM_UNCOMPARABLE",
  "FAILED",
  "UNKNOWN_STATE",
  "REORDERED",
] as const;
type Code = (typeof frameworkLedgerCodes)[number];
export function compareFrameworkLedger(
  manifest: Pick<FrameworkManifest, "framework" | "entries">,
  ledger: Omit<FrameworkLedger, "coverage"> &
    Partial<Pick<FrameworkLedger, "coverage">> & {
      rankGaps?: readonly { after: number; before: number }[];
    },
) {
  if (manifest.framework !== ledger.framework)
    throw Error("FRAMEWORK_MISMATCH");
  const pos = new Map(manifest.entries.map((e, i) => [e.id, i])),
    seen = new Set<string>();
  const findings: { code: Code; ordinal: number | null }[] = [];
  const occurrences = new Map<string, number>();
  for (const e of ledger.entries)
    occurrences.set(e.id, (occurrences.get(e.id) ?? 0) + 1);
  let last = -1,
    matched = 0;
  const add = (code: Code, i: number | undefined) =>
    findings.push({ code, ordinal: i === undefined ? null : i + 1 });
  for (const e of ledger.entries) {
    const i = pos.get(e.id);
    const duplicate = seen.has(e.id);
    if (duplicate) add("DUPLICATE", i);
    seen.add(e.id);
    if (e.state === "failed") add("FAILED", i);
    else if (e.state === "unknown") add("UNKNOWN_STATE", i);
    if (i === undefined) {
      if (!duplicate) add("MISSING_LOCAL", i);
      continue;
    }
    if (!duplicate) {
      if (i < last) add("REORDERED", i);
      last = Math.max(last, i);
    }
    if (e.checksumKind !== "raw-sha256") add("CHECKSUM_UNCOMPARABLE", i);
    else if (e.checksum !== manifest.entries[i]!.sha256)
      add("CHECKSUM_CHANGED", i);
    else if (e.state === "applied" && occurrences.get(e.id) === 1) matched++;
  }
  const coverage = ledger.coverage ?? "legacy-unverified";
  for (const [i, e] of manifest.entries.entries())
    if (!seen.has(e.id))
      add(coverage === "declared-complete" ? "NOT_APPLIED" : "NOT_LISTED", i);
  const counts = Object.fromEntries(
    frameworkLedgerCodes.map((code) => [
      code,
      findings.filter((f) => f.code === code).length,
    ]),
  ) as Record<Code, number>;
  return {
    kind: "framework-ledger-review" as const,
    framework: manifest.framework,
    matched,
    coverage,
    completeHistory: false as const,
    rankGaps: ledger.rankGaps ?? [],
    findings,
    counts,
    provenance: "declared-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    writes: false as const,
  };
}
