import { exactRecord } from "./rehearsal-contract.js";
import { frameworkId, sqlPath } from "./framework-manifest.js";
import { declaredPostgres, limits } from "./migrations.js";
type Entry = { id: string; path: string; dependsOn: string[] };
function fail(): never {
  throw Error("INVALID_NATIVE_REVISION_SELECTION");
}
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export function topologicalRevisions(entries: readonly Entry[]) {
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
    ordered: Entry[] = [];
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
// Metadata explicitly exported by the owner, never import Python/TypeScript modules.
export function parseNativeRevisions(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "framework",
    "version",
    "revisions",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "native-revision-selection" ||
    (r.framework !== "alembic" && r.framework !== "typeorm") ||
    typeof r.version !== "string" ||
    !Array.isArray(r.revisions) ||
    !r.revisions.length ||
    r.revisions.length > limits.files
  )
    return fail();
  const version = declaredPostgres(r.version).version;
  if (r.framework === "alembic") {
    const entries = r.revisions.map((raw) => {
      const e = exactRecord(raw, [
          "revision",
          "down_revision",
          "depends_on",
          "path",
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
        dependsOn: [...parents, ...e.depends_on].map(frameworkId).sort(compare),
      };
    });
    return {
      framework: r.framework,
      version,
      entries: topologicalRevisions(entries),
    };
  }
  const rows = r.revisions
    .map((raw) => {
      const e = exactRecord(raw, ["name", "timestamp", "path"]),
        id = frameworkId(e.name),
        path = sqlPath(e.path);
      if (
        typeof e.timestamp !== "string" ||
        !/^\d{13}$/.test(e.timestamp) ||
        !id.endsWith(e.timestamp)
      )
        return fail();
      return { id, path, dependsOn: [], timestamp: e.timestamp };
    })
    .sort((a, b) => compare(a.timestamp, b.timestamp));
  if (
    new Set(rows.map((e) => e.timestamp)).size !== rows.length ||
    new Set(rows.map((e) => e.id.toLowerCase())).size !== rows.length ||
    new Set(rows.map((e) => e.path.toLowerCase())).size !== rows.length
  )
    throw Error("AMBIGUOUS_NATIVE_REVISION");
  return {
    framework: r.framework,
    version,
    entries: rows.map(({ timestamp, ...e }) => e),
  };
}
