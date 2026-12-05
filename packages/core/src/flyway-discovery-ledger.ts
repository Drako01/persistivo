import { exactRecord, boundedInteger } from "./rehearsal-contract.js";
import { classifyFrameworkPaths } from "./framework-discovery.js";
import { nativeVersion, observedRankGaps } from "./native-framework.js";

/** Declared native SQL history. Repeatable reruns are not duplicate versioned migrations.
 * Native checksums are not compared to raw file SHA-256. */
export function reviewFlywayDiscoveryLedger(
  paths: readonly string[],
  input: unknown,
) {
  const plan = classifyFrameworkPaths("flyway", paths);
  const r = exactRecord(input, ["schemaVersion", "kind", "coverage", "rows"]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "flyway-sql-history" ||
    (r.coverage !== "partial" && r.coverage !== "declared-complete") ||
    !Array.isArray(r.rows) ||
    r.rows.length > 1000
  )
    throw Error("FLYWAY_HISTORY_INVALID");
  const rows = r.rows
    .map((value) => {
      const e = exactRecord(value, [
        "installed_rank",
        "version",
        "script",
        "checksum",
        "success",
        "type",
      ]);
      if (
        e.type !== "SQL" ||
        typeof e.script !== "string" ||
        !/^(?:V[0-9]+(?:[._][0-9]+)*__[A-Za-z0-9_-]+|R__[A-Za-z0-9_-]+)\.sql$/.test(
          e.script,
        ) ||
        typeof e.success !== "boolean"
      )
        throw Error("FLYWAY_HISTORY_INVALID");
      const repeatable = e.version === null;
      if (repeatable !== e.script.startsWith("R__"))
        throw Error("FLYWAY_HISTORY_IDENTITY");
      const id = repeatable
        ? e.script.slice(0, -4)
        : nativeVersion("flyway", e.script);
      if (
        !repeatable &&
        (typeof e.version !== "string" ||
          !/^\d+(?:[._]\d+)*$/.test(e.version) ||
          e.version.length > 60 ||
          nativeVersion("flyway", "V" + e.version + "__history.sql") !== id)
      )
        throw Error("FLYWAY_HISTORY_IDENTITY");
      return {
        rank: boundedInteger(e.installed_rank, 1, 2147483647),
        id,
        script: e.script,
        repeatable,
        checksum:
          e.checksum === null
            ? null
            : boundedInteger(e.checksum, -2147483648, 2147483647),
        success: e.success,
      };
    })
    .sort((a, b) => a.rank - b.rank);
  if (new Set(rows.map((row) => row.rank)).size !== rows.length)
    throw Error("FLYWAY_HISTORY_RANK");
  const positions = new Map(
    plan.migrations.map((m, i) => [m.id, { migration: m, ordinal: i + 1 }]),
  );
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = groups.get(row.id) ?? [];
    group.push(row);
    groups.set(row.id, group);
  }
  const findings: { code: string; ordinal: number | null }[] = [];
  const states = plan.migrations.map((m, i) => {
    const ordinal = i + 1,
      group = groups.get(m.id) ?? [],
      latest = group.at(-1);
    if (!latest) {
      findings.push({
        code: r.coverage === "declared-complete" ? "NOT_APPLIED" : "NOT_LISTED",
        ordinal,
      });
      return {
        ordinal,
        kind: m.kind,
        observedRuns: 0,
        state: "unknown",
        checksumChangedBetweenRuns: false,
      };
    }
    if (m.kind === "versioned" && group.length > 1)
      findings.push({ code: "DUPLICATE", ordinal });
    if (group.some((row) => row.script !== m.up.split("/").at(-1)))
      findings.push({ code: "SCRIPT_MISMATCH", ordinal });
    if (!latest.success) findings.push({ code: "FAILED", ordinal });
    if (latest.checksum !== null)
      findings.push({ code: "CHECKSUM_UNCOMPARABLE", ordinal });
    const observedChecksums = new Set(
      group.filter((row) => row.checksum !== null).map((row) => row.checksum),
    );
    return {
      ordinal,
      kind: m.kind,
      observedRuns: group.length,
      state: latest.success ? "observed-applied" : "observed-failed",
      checksumChangedBetweenRuns: observedChecksums.size > 1,
    };
  });
  for (const id of groups.keys())
    if (!positions.has(id))
      findings.push({ code: "MISSING_LOCAL", ordinal: null });
  return {
    kind: "flyway-discovery-ledger-review",
    coverage: r.coverage,
    states,
    findings,
    rankGaps: observedRankGaps(rows),
    provenance: "external-unverified",
    verdict: "INCONCLUSIVE",
    executable: false,
  };
}
