import { exactRecord, boundedInteger } from "./rehearsal-contract.js";
import {
  frameworkId,
  parseFrameworkLedger,
  ledgerProjectionRecord,
  ledgerCoverageFields,
} from "./framework-manifest.js";
import { limits } from "./migrations.js";
import { observedRankGaps } from "./native-framework.js";
// Single explicitly exported changelog scope. The exporter must exclude rows from other
// changelogs; the native MD5 checksum is not a raw SQL SHA-256 digest.
export function normalizeLiquibaseLedger(value: unknown) {
  const { r, coverage } = ledgerProjectionRecord(value, "rows");
  if (
    r.kind !== "native-ledger-projection" ||
    r.framework !== "liquibase" ||
    !Array.isArray(r.rows) ||
    r.rows.length > limits.files
  )
    throw Error("INVALID_LIQUIBASE_LEDGER");
  const rows = r.rows
    .map((raw) => {
      const e = exactRecord(raw, [
          "id",
          "author",
          "orderexecuted",
          "md5sum",
          "exectype",
        ]),
        author = frameworkId(e.author),
        id = frameworkId(e.id);
      if (
        author.includes(".") ||
        id.includes(".") ||
        !(
          e.md5sum === null ||
          (typeof e.md5sum === "string" &&
            /^[1-9]\d?:[a-f0-9]{32}$/.test(e.md5sum))
        ) ||
        !["EXECUTED", "RERAN", "MARK_RAN", "FAILED", "SKIPPED"].includes(
          String(e.exectype),
        ) ||
        typeof e.exectype !== "string"
      )
        throw Error("INVALID_LIQUIBASE_LEDGER_ROW");
      return {
        rank: boundedInteger(e.orderexecuted, 1, 2147483647),
        id: frameworkId(author + "." + id),
        checksum: e.md5sum,
        checksumKind: e.md5sum === null ? "unavailable" : "native",
        state:
          e.exectype === "EXECUTED" || e.exectype === "RERAN"
            ? "applied"
            : e.exectype === "FAILED"
              ? "failed"
              : "unknown",
      };
    })
    .sort((a, b) => a.rank - b.rank);
  if (new Set(rows.map((e) => e.rank)).size !== rows.length)
    throw Error("AMBIGUOUS_LEDGER_ORDER");
  return {
    ...parseFrameworkLedger({
      ...ledgerCoverageFields(coverage),
      kind: "framework-ledger-export",
      framework: "liquibase",
      entries: rows.map(({ rank, ...e }) => e),
    }),
    rankGaps: observedRankGaps(rows),
  };
}
