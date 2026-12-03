import { exactRecord, boundedInteger } from "./rehearsal-contract.js";
import {
  frameworkId,
  parseFrameworkLedger,
  type FrameworkManifest,
} from "./framework-manifest.js";
import { limits } from "./migrations.js";
import { compareFrameworkLedger } from "./framework-ledger.js";
function fail(): never {
  throw Error("INVALID_NATIVE_LEDGER_STATE");
}
// Current-state metadata is not a complete ledger. Never infer all previous versions applied.
export function reviewNativeState(
  manifest: Pick<FrameworkManifest, "framework" | "entries">,
  value: unknown,
) {
  const r = exactRecord(value, ["schemaVersion", "kind", "framework", "state"]);
  if (
    r.schemaVersion !== 1 ||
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
      matchedCurrent: ordinal >= 0,
      currentOrdinal: ordinal < 0 ? null : ordinal + 1,
      dirty: s.dirty,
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
      parseFrameworkLedger({
        schemaVersion: 1,
        kind: "framework-ledger-export",
        framework: "typeorm",
        entries: rows.map(({ rank, ...e }) => e),
      }),
    );
  }
  return fail();
}
