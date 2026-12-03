import { sqlPath } from "../../core/src/framework-manifest.js";
import { limits } from "../../core/src/migrations.js";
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
      if (targets.length >= 200) return targets;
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
  return targets;
}
