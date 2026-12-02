import type {
  FrameworkManifest,
  FrameworkLedger,
} from "./framework-manifest.js";
export const frameworkLedgerCodes = [
  "DUPLICATE",
  "MISSING_LOCAL",
  "NOT_APPLIED",
  "CHECKSUM_CHANGED",
  "CHECKSUM_UNCOMPARABLE",
  "FAILED",
  "UNKNOWN_STATE",
  "REORDERED",
] as const;
type Code = (typeof frameworkLedgerCodes)[number];
export function compareFrameworkLedger(
  manifest: Pick<FrameworkManifest, "framework" | "entries">,
  ledger: FrameworkLedger,
) {
  if (manifest.framework !== ledger.framework)
    throw Error("FRAMEWORK_MISMATCH");
  const pos = new Map(manifest.entries.map((e, i) => [e.id, i])),
    seen = new Set<string>();
  const findings: { code: Code; ordinal: number | null }[] = [];
  let last = -1,
    matched = 0;
  const add = (code: Code, i: number | undefined) =>
    findings.push({ code, ordinal: i === undefined ? null : i + 1 });
  for (const e of ledger.entries) {
    const i = pos.get(e.id);
    if (seen.has(e.id)) {
      add("DUPLICATE", i);
      continue;
    }
    seen.add(e.id);
    if (i === undefined) {
      add("MISSING_LOCAL", i);
      continue;
    }
    if (i < last) add("REORDERED", i);
    last = Math.max(last, i);
    if (e.state === "failed") add("FAILED", i);
    else if (e.state === "unknown") add("UNKNOWN_STATE", i);
    if (e.checksumKind !== "raw-sha256") add("CHECKSUM_UNCOMPARABLE", i);
    else if (e.checksum !== manifest.entries[i]!.sha256)
      add("CHECKSUM_CHANGED", i);
    else if (e.state === "applied") matched++;
  }
  for (const [i, e] of manifest.entries.entries())
    if (!seen.has(e.id)) add("NOT_APPLIED", i);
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
    findings,
    counts,
    provenance: "declared-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    writes: false as const,
  };
}
