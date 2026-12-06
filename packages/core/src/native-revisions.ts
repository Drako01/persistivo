import { exactRecord } from "./rehearsal-contract.js";
import { frameworkId, sqlPath } from "./framework-manifest.js";
import { declaredPostgres, limits } from "./migrations.js";
import { resolveEngine } from "./engine-registry.js";
import { describeProductEngine } from "./product-engine-registry.js";
type Entry = { id: string; path: string; dependsOn: string[] };
function fail(): never {
  throw Error("INVALID_NATIVE_REVISION_SELECTION");
}
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export function topologicalRevisions<T extends Entry>(entries: readonly T[]) {
  if (!entries.length || entries.length > limits.files) return fail();
  const map = new Map(entries.map((e) => [e.id, e]));
  if (
    map.size !== entries.length ||
    new Set(entries.map((e) => e.id.toLowerCase())).size !== entries.length ||
    new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length
  )
    return fail();
  const incoming = new Map(entries.map((e) => [e.id, e.dependsOn.length]));
  const outgoing = new Map<string, string[]>();
  for (const e of entries) {
    if (
      new Set(e.dependsOn).size !== e.dependsOn.length ||
      e.dependsOn.includes(e.id) ||
      e.dependsOn.some((d) => !map.has(d))
    )
      throw Error("UNRESOLVED_NATIVE_DEPENDENCY");
    for (const d of e.dependsOn) {
      const a = outgoing.get(d) ?? [];
      a.push(e.id);
      outgoing.set(d, a);
    }
  }
  const ready = entries
      .filter((e) => !incoming.get(e.id))
      .map((e) => e.id)
      .sort(compare),
    ordered: T[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    ordered.push(map.get(id)!);
    for (const next of outgoing.get(id) ?? []) {
      const n = incoming.get(next)! - 1;
      incoming.set(next, n);
      if (n === 0) {
        ready.push(next);
        ready.sort(compare);
      }
    }
  }
  if (ordered.length !== entries.length) throw Error("CYCLIC_NATIVE_REVISIONS");
  return ordered;
}
type RevisionFramework = "alembic" | "typeorm";
type PhaseEntry = Entry & { down: string | null };

function revisionRows(
  framework: RevisionFramework,
  revisions: unknown[],
  phases: boolean,
): PhaseEntry[] {
  const downPath = (e: Record<string, unknown>) =>
    phases && e.down !== null ? sqlPath(e.down) : null;
  if (framework === "alembic") {
    const entries = revisions.map((raw) => {
      const e = exactRecord(raw, [
          "revision",
          "down_revision",
          "depends_on",
          "path",
          ...(phases ? ["down"] : []),
        ]),
        id = frameworkId(e.revision),
        path = sqlPath(e.path);
      const parents =
        e.down_revision === null
          ? []
          : Array.isArray(e.down_revision)
            ? e.down_revision
            : [e.down_revision];
      if (
        !Array.isArray(e.depends_on) ||
        parents.length > limits.files ||
        e.depends_on.length > limits.files
      )
        return fail();
      return {
        id,
        path,
        down: downPath(e),
        dependsOn: [...parents, ...e.depends_on].map(frameworkId).sort(compare),
      };
    });
    return topologicalRevisions(entries);
  }
  const rows = revisions
    .map((raw) => {
      const e = exactRecord(raw, [
          "name",
          "timestamp",
          "path",
          ...(phases ? ["down"] : []),
        ]),
        id = frameworkId(e.name),
        path = sqlPath(e.path);
      if (
        typeof e.timestamp !== "string" ||
        !/^\d{13}$/.test(e.timestamp) ||
        !id.endsWith(e.timestamp) ||
        (phases && !/^[A-Za-z][A-Za-z0-9_]*\d{13}$/.test(id))
      )
        return fail();
      return {
        id,
        path,
        down: downPath(e),
        dependsOn: [],
        timestamp: e.timestamp,
      };
    })
    .sort((a, b) => compare(a.timestamp, b.timestamp));
  if (
    new Set(rows.map((e) => e.timestamp)).size !== rows.length ||
    new Set(rows.map((e) => e.id.toLowerCase())).size !== rows.length ||
    new Set(rows.map((e) => e.path.toLowerCase())).size !== rows.length
  )
    throw Error("AMBIGUOUS_NATIVE_REVISION");
  return rows.map(({ timestamp, ...e }) => e);
}

function selection(input: unknown, phases: boolean) {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "framework",
    "version",
    "revisions",
    ...(phases ? ["engine"] : []),
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !==
      (phases
        ? "native-revision-phase-selection"
        : "native-revision-selection") ||
    (r.framework !== "alembic" && r.framework !== "typeorm") ||
    typeof r.version !== "string" ||
    !Array.isArray(r.revisions) ||
    !r.revisions.length ||
    r.revisions.length > limits.files
  )
    return fail();
  return {
    framework: r.framework,
    version: r.version,
    engine: r.engine,
    revisions: r.revisions,
  } as const;
}

// Historical PostgreSQL forward-only export contract remains unchanged.
export function parseNativeRevisions(value: unknown) {
  const r = selection(value, false);
  const version = declaredPostgres(r.version).version;
  return {
    framework: r.framework,
    version,
    entries: revisionRows(r.framework, r.revisions, false).map(
      ({ id, path, dependsOn }) => ({ id, path, dependsOn }),
    ),
  };
}

/** Explicit native revision metadata with independently supplied SQL phases.
 * The graph is never reconstructed from imported Python or TypeScript code. */
export function parseNativeRevisionPhases(value: unknown) {
  const r = selection(value, true);
  const profile =
    r.engine === "sqlserver"
      ? describeProductEngine(r.engine, r.version)
      : resolveEngine(r.engine).describe(r.version);
  const entries = revisionRows(r.framework, r.revisions, true);
  const paths = entries.flatMap((e) => (e.down ? [e.path, e.down] : [e.path]));
  if (
    paths.length > limits.files ||
    new Set(paths.map((path) => path.toLowerCase())).size !== paths.length
  )
    throw Error("FRAMEWORK_PHASE_PATHS");
  return {
    framework: r.framework,
    engine: profile.family,
    version: profile.version,
    entries,
  };
}
