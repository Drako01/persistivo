import { createHash } from "node:crypto";
import { importCatalogCapture } from "../../core/src/catalog-capture.js";
import { readLocalJson } from "./local-file.js";
import { loadCatalog } from "./metadata-analysis.js";
import { catalogDependencies } from "../../core/src/dependencies.js";
import { compareSchemas, type Difference } from "../../core/src/schema-diff.js";
import type { Snapshot } from "../../core/src/catalog.js";
import { driftReviewPriority } from "../../core/src/drift-priority.js";
import { rootGuard } from "./runtime-journal-store.js";
import { snapshotSource } from "./snapshot-source.js";
import type { FindingTarget } from "./finding-targets.js";

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function projectPostgresCatalog(snapshot: Snapshot) {
  const graph = catalogDependencies(snapshot),
    refs = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    if (edge.status !== "resolved") continue;
    const from = hash(edge.from),
      targets = refs.get(from) ?? new Set<string>();
    targets.add(hash(edge.to));
    refs.set(from, targets);
  }
  return {
    family: "postgresql" as const,
    version: snapshot.engine.version,
    objects: snapshot.tables.map((t) => {
      const key = hash([t.namespace, t.name]);
      const dependencies = [...(refs.get(key) ?? [])];
      const components = [
        ...t.columns.map((x) => ({
          kind: "column",
          key: hash([key, "column", x.name]),
          digest: hash(x),
        })),
        ...t.constraints.map((x) => ({
          kind: "constraint",
          key: hash([key, "constraint", x.name]),
          digest: hash(x),
        })),
        ...t.indexes.map((x) => ({
          kind: "index",
          key: hash([key, "index", x.name]),
          digest: hash(x),
        })),
      ];
      return { key, digest: hash(t), dependencies, components };
    }),
    unresolved: graph.unresolved,
    dependencyIssues: graph.edges
      .filter((e) => e.status !== "resolved")
      .map((e) => ({ from: hash(e.from), to: hash(e.to), status: e.status })),
    cycleGroups: graph.cycles.length,
    release: "INCONCLUSIVE" as const,
  };
}
export async function postgresCatalogView(root: string, file: string) {
  const c = await loadCatalog(root, file);
  return {
    ...projectPostgresCatalog(c.snapshot),
    normalizedSha256: c.normalizedSha256,
  };
}
export async function postgresDriftView(
  root: string,
  before: string,
  after: string,
  onSources?: (targets: readonly FindingTarget[]) => void,
) {
  const guard = await rootGuard(root),
    a = await loadCatalog(guard.selected, before),
    b = await loadCatalog(guard.selected, after),
    diff = compareSchemas(a.snapshot, b.snapshot);
  if (
    (await loadCatalog(guard.selected, before)).inputSha256 !== a.inputSha256 ||
    (await loadCatalog(guard.selected, after)).inputSha256 !== b.inputSha256
  )
    throw Error("CATALOG_CHANGED");
  await guard.verify();
  const inputs = [
    snapshotSource(before, "before", a.inputSha256, a.inputBytes),
    snapshotSource(after, "after", b.inputSha256, b.inputBytes),
  ];
  onSources?.(inputs.map((input) => input.target));
  const kind = (d: Difference) =>
    d.certainty === "unknown" ? "unknown" : "changed";
  return {
    family: "postgresql",
    version: a.snapshot.engine.version,
    comparable: diff.comparable,
    limitations: diff.limitations,
    changes: diff.differences
      .filter((d) => d.object === "table")
      .map((d) => ({
        key: hash(d.identity),
        kind: kind(d),
        difference: d.kind,
        certainty: d.certainty,
        priority: driftReviewPriority(d),
      })),
    componentChanges: diff.differences
      .filter((d) => d.object !== "table")
      .map((d) => ({
        object: hash(d.identity.slice(0, 2)),
        key: hash([hash(d.identity.slice(0, 2)), d.object, d.identity[2]]),
        component: d.object,
        kind: kind(d),
        ...(d.typeTransition ? { typeTransition: d.typeTransition } : {}),
        difference: d.kind,
        certainty: d.certainty,
        fields: d.fields,
        priority: driftReviewPriority({ ...d, component: d.object }),
      })),
    beforeSha256: a.normalizedSha256,
    afterSha256: b.normalizedSha256,
    driftSources: inputs.map((input) => input.summary),
    release: "INCONCLUSIVE",
  };
}

export async function postgresCaptureView(root: string, file: string) {
  const raw = await readLocalJson(root, file, 5 * 1024 * 1024),
    capture = importCatalogCapture(raw.value);
  return {
    ...projectPostgresCatalog(capture.snapshot),
    normalizedSha256: hash({
      snapshot: capture.snapshot,
      omitted: capture.omitted,
      serverVersionNum: capture.serverVersionNum,
    }),
  };
}
