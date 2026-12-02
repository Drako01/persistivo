import { exactRecord, boundedInteger } from "./rehearsal-contract.js";
import { frameworkId, sqlPath } from "./framework-manifest.js";
export function parseProjectIndex(value: unknown) {
  const r = exactRecord(value, ["schemaVersion", "kind", "projects"]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "project-index" ||
    !Array.isArray(r.projects) ||
    r.projects.length < 1 ||
    r.projects.length > 20
  )
    throw Error("INVALID_PROJECT_INDEX");
  const projects = r.projects.map((raw) => {
    const e = exactRecord(raw, ["id", "directory", "manifest"]),
      id = frameworkId(e.id);
    if (
      typeof e.directory !== "string" ||
      e.directory.length > 160 ||
      typeof e.manifest !== "string" ||
      !/^[A-Za-z0-9_-]{1,80}\.json$/.test(e.manifest)
    )
      throw Error("INVALID_PROJECT_INDEX");
    sqlPath(e.directory + "/guard.sql");
    return { id, directory: e.directory, manifest: e.manifest };
  });
  const dirs = projects.map((p) => p.directory.toLowerCase());
  if (
    new Set(projects.map((p) => p.id.toLowerCase())).size !== projects.length ||
    dirs.some((a, i) =>
      dirs.some((b, j) => i !== j && (a === b || a.startsWith(b + "/"))),
    )
  )
    throw Error("OVERLAPPING_PROJECTS");
  return projects;
}
export function parseRetentionPolicy(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "asOf",
    "days",
    "keep",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "runtime-retention-review" ||
    typeof r.asOf !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.asOf)
  )
    throw Error("INVALID_RETENTION_POLICY");
  const at = Date.parse(r.asOf);
  if (!Number.isFinite(at) || new Date(at).toISOString() !== r.asOf)
    throw Error("INVALID_RETENTION_POLICY");
  return {
    asOf: r.asOf,
    at,
    days: boundedInteger(r.days, 1, 365),
    keep: boundedInteger(r.keep, 1, 100),
  };
}
type RetentionRun = {
  runId: string;
  status: string;
  residual: boolean | null;
  evidence: boolean;
  lastAt: string | null;
};
export function planRetention(
  runs: readonly RetentionRun[],
  policy: ReturnType<typeof parseRetentionPolicy>,
) {
  if (
    runs.length > 100 ||
    new Set(runs.map((r) => r.runId)).size !== runs.length
  )
    throw Error("INVALID_RETENTION_HISTORY");
  const ordered = [...runs].sort(
    (a, b) =>
      (b.lastAt ?? "").localeCompare(a.lastAt ?? "") ||
      a.runId.localeCompare(b.runId),
  );
  const decisions = ordered.map((r, i) => {
    const at = r.lastAt === null ? NaN : Date.parse(r.lastAt);
    const reason =
      r.status !== "TERMINAL" ||
      r.residual !== false ||
      !r.evidence ||
      !Number.isFinite(at) ||
      at > policy.at
        ? "PROTECTED"
        : i < policy.keep
          ? "KEEP_RECENT"
          : at >= policy.at - policy.days * 86400000
            ? "KEEP_AGE"
            : "REVIEW_EXPIRY";
    return { ordinal: i + 1, reason };
  });
  return {
    kind: "runtime-retention-preview",
    decisions,
    reviewExpiry: decisions.filter((r) => r.reason === "REVIEW_EXPIRY").length,
    protected: decisions.filter((r) => r.reason === "PROTECTED").length,
    deleted: 0,
    automaticDeletion: false,
    verdict: "BLOCKED",
  } as const;
}
