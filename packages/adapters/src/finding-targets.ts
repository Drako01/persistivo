import { sqlPath } from "../../core/src/framework-manifest.js";
import { limits } from "../../core/src/migrations.js";
import { maxReviewSources } from "../../core/src/review-source-slots.js";
export type FindingTarget = {
  sourceKind?: "snapshot";
  relativePath: string;
  sha256: string;
  bytes: number;
  line: number;
  column: number;
};
const row = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
export const integer = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
export const digest = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
export function pathOk(v: unknown): v is string {
  try {
    return typeof v === "string" && sqlPath(v) === v;
  } catch {
    return false;
  }
}
/** Row indices are host-local capabilities; the Webview never submits a path or location. */
export function findingTargets(
  value: unknown,
): readonly (FindingTarget | null)[] {
  const outer = row(value),
    r = row(outer.report ?? value);
  const migrations = r.migrations ?? r.files;
  if (!Array.isArray(migrations)) return [];
  const targets: (FindingTarget | null)[] = [];
  for (const raw of migrations.slice(0, 100)) {
    const m = row(raw);
    if (!Array.isArray(m.findings)) continue;
    for (const rawFinding of m.findings) {
      if (targets.length >= maxReviewSources) return targets;
      const f = row(rawFinding);
      targets.push(
        pathOk(m.relativePath) &&
          digest(m.sha256) &&
          integer(m.bytes, 0, limits.bytes) &&
          f.sourceHash === m.sha256 &&
          integer(f.line, 1, limits.bytes) &&
          integer(f.column, 1, limits.bytes)
          ? {
              relativePath: m.relativePath,
              sha256: m.sha256,
              bytes: m.bytes,
              line: f.line,
              column: f.column,
            }
          : null,
      );
    }
  }
  const dependencies = row(r.dependencyAssessment ?? r.dependencies);
  if (!Array.isArray(dependencies.edges)) return targets;
  for (const edge of dependencies.edges) {
    if (targets.length >= maxReviewSources) break;
    const e = row(edge);
    const candidates = migrations.filter((m) => row(m).ordinal === e.from);
    const m = row(candidates.length === 1 ? candidates[0] : null);
    const statements = row(m.inspection ?? m.grammar).statements;
    const s =
      Array.isArray(statements) && integer(e.statement, 1, statements.length)
        ? row(statements[e.statement - 1])
        : e.statement === undefined && e.origin === "declared"
          ? { line: 1, column: 1 }
          : {};
    targets.push(
      pathOk(m.relativePath) &&
        digest(m.sha256) &&
        integer(m.bytes, 0, limits.bytes) &&
        integer(s.line, 1, limits.bytes) &&
        integer(s.column, 1, limits.bytes)
        ? {
            relativePath: m.relativePath,
            sha256: m.sha256,
            bytes: m.bytes,
            line: s.line,
            column: s.column,
          }
        : null,
    );
  }
  return targets;
}
