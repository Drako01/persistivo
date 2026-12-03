import { exactRecord, boundedInteger } from "./rehearsal-contract.js";
import {
  frameworkId,
  parseFrameworkLedger,
  ledgerCoverageFields,
  type FrameworkManifest,
} from "./framework-manifest.js";
import { limits } from "./migrations.js";
import { compareFrameworkLedger } from "./framework-ledger.js";
import { gooseVersion } from "./goose-native.js";
import { observedRankGaps } from "./native-framework.js";
function fail(): never {
  throw Error("INVALID_NATIVE_LEDGER_STATE");
}
// Current-state metadata is not a complete ledger. Never infer all previous versions applied.
export function reviewNativeState(
  manifest: Pick<FrameworkManifest, "framework" | "entries">,
  value: unknown,
) {
  const v2 =
    !!value &&
    typeof value === "object" &&
    (value as { schemaVersion?: unknown }).schemaVersion === 2;
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "framework",
    "state",
    ...(v2 ? ["coverage"] : []),
  ]);
  if (
    r.schemaVersion !== (v2 ? 2 : 1) ||
    (v2 &&
      (r.framework !== "typeorm" ||
        (r.coverage !== "partial" && r.coverage !== "declared-complete"))) ||
    r.kind !== "native-state-projection" ||
    r.framework !== manifest.framework
  )
    return fail();
  if (r.framework === "go-migrate") {
    const s = exactRecord(r.state, ["version", "dirty"]);
    if (
      typeof s.version !== "string" ||
      !/^(?:-1|\d{1,18})$/.test(s.version) ||
      typeof s.dirty !== "boolean"
    )
      return fail();
    const id = BigInt(s.version).toString(),
      ordinal = manifest.entries.findIndex((e) => e.id === id);
    return {
      kind: "native-state-review",
      framework: r.framework,
      uninitialized: id === "-1",
      matchedCurrent: ordinal >= 0 && id !== "-1",
      currentOrdinal: ordinal < 0 || id === "-1" ? null : ordinal + 1,
      dirty: s.dirty,
      completeHistory: false,
      verdict: "INCONCLUSIVE",
      executable: false,
    } as const;
  }
  if (r.framework === "goose") {
    // The exported rows are observations, not proof of a complete event history.
    const s = exactRecord(r.state, ["rows"]);
    if (!Array.isArray(s.rows) || s.rows.length > limits.files) return fail();
    const positions = new Map(
      manifest.entries.map((e, i) => {
        if (e.id !== gooseVersion(e.path) || e.id === "0") return fail();
        return [e.id, i + 1] as const;
      }),
    );
    if (positions.size !== manifest.entries.length) return fail();
    const rows = s.rows
      .map((raw) => {
        const e = exactRecord(raw, ["id", "version_id", "is_applied"]);
        if (
          typeof e.version_id !== "string" ||
          !/^\d{1,18}$/.test(e.version_id) ||
          typeof e.is_applied !== "boolean"
        )
          return fail();
        return {
          rank: boundedInteger(e.id, 1, Number.MAX_SAFE_INTEGER),
          version: BigInt(e.version_id).toString(),
          applied: e.is_applied,
        };
      })
      .sort((a, b) => a.rank - b.rank);
    if (new Set(rows.map((e) => e.rank)).size !== rows.length) return fail();
    const latest = new Map<string, boolean>();
    for (const row of rows) latest.set(row.version, row.applied);
    const baselineObserved = latest.get("0") === true;
    latest.delete("0");
    const appliedOrdinals: number[] = [],
      revertedOrdinals: number[] = [],
      unlistedOrdinals: number[] = [];
    let unknownVersions = 0;
    for (const [version, applied] of latest) {
      const ordinal = positions.get(version);
      if (ordinal === undefined) unknownVersions++;
      else (applied ? appliedOrdinals : revertedOrdinals).push(ordinal);
    }
    for (const [version, ordinal] of positions)
      if (!latest.has(version)) unlistedOrdinals.push(ordinal);
    return {
      kind: "native-state-review",
      framework: r.framework,
      baselineObserved,
      observedRows: rows.length,
      rankGaps: observedRankGaps(rows),
      appliedOrdinals: appliedOrdinals.sort((a, b) => a - b),
      revertedOrdinals: revertedOrdinals.sort((a, b) => a - b),
      unlistedOrdinals,
      unknownVersions,
      completeHistory: false,
      verdict: "INCONCLUSIVE",
      executable: false,
    } as const;
  }
  if (r.framework === "alembic") {
    const s = exactRecord(r.state, ["heads"]);
    if (!Array.isArray(s.heads) || s.heads.length > limits.files) return fail();
    const heads = s.heads.map(frameworkId);
    if (new Set(heads).size !== heads.length) return fail();
    const ordinals = heads
      .map((id) => manifest.entries.findIndex((e) => e.id === id))
      .filter((i) => i >= 0)
      .map((i) => i + 1)
      .sort((a, b) => a - b);
    return {
      kind: "native-state-review",
      framework: r.framework,
      matchedHeads: ordinals,
      unknownHeads: heads.length - ordinals.length,
      completeHistory: false,
      verdict: "INCONCLUSIVE",
      executable: false,
    } as const;
  }
  if (r.framework === "typeorm") {
    const s = exactRecord(r.state, ["rows"]);
    if (!Array.isArray(s.rows) || s.rows.length > limits.files) return fail();
    const rows = s.rows
      .map((raw) => {
        const e = exactRecord(raw, ["id", "timestamp", "name"]),
          rank = boundedInteger(e.id, 1, 2147483647),
          name = frameworkId(e.name);
        if (
          typeof e.timestamp !== "string" ||
          !/^\d{13}$/.test(e.timestamp) ||
          !name.endsWith(e.timestamp)
        )
          return fail();
        return {
          rank,
          id: name,
          checksumKind: "unavailable",
          checksum: null,
          state: "applied",
        };
      })
      .sort((a, b) => a.rank - b.rank);
    if (new Set(rows.map((e) => e.rank)).size !== rows.length) return fail();
    return compareFrameworkLedger(
      manifest,
      {
        ...parseFrameworkLedger({
          ...ledgerCoverageFields(
            v2 && r.coverage === "declared-complete"
              ? "declared-complete"
              : v2
                ? "partial"
                : "legacy-unverified",
          ),
          kind: "framework-ledger-export",
          framework: "typeorm",
          entries: rows.map(({ rank, ...e }) => e),
        }),
        rankGaps: observedRankGaps(rows),
      },
    );
  }
  return fail();
}
