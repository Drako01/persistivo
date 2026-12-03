import { createHash } from "node:crypto";
import {
  importCatalogCapture,
  normalizePostgresReviewSnapshot,
} from "../../core/src/catalog-capture.js";
import { readLocalJson } from "./local-file.js";
import { loadCatalog, verifyCatalogInputs } from "./metadata-analysis.js";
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
  const guard = await rootGuard(root);
  const c = await loadCatalog(guard.selected, file);
  const projected = projectPostgresCatalog(c.snapshot);
  await verifyCatalogInputs(guard, [{ file, inputSha256: c.inputSha256 }]);
  return {
    ...projected,
    normalizedSha256: c.normalizedSha256,
  };
}
export function projectPostgresDrift(diff: ReturnType<typeof compareSchemas>) {
  const kind = (d: Difference) =>
    d.certainty === "unknown" ? "unknown" : "changed";
  return {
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
  await verifyCatalogInputs(guard, [
    { file: before, inputSha256: a.inputSha256 },
    { file: after, inputSha256: b.inputSha256 },
  ]);
  const inputs = [
    snapshotSource(before, "before", a.inputSha256, a.inputBytes),
    snapshotSource(after, "after", b.inputSha256, b.inputBytes),
  ];
  onSources?.(inputs.map((input) => input.target));
  return {
    family: "postgresql",
    version: a.snapshot.engine.version,
    ...projectPostgresDrift(diff),
    beforeSha256: a.normalizedSha256,
    afterSha256: b.normalizedSha256,
    driftSources: inputs.map((input) => input.summary),
    release: "INCONCLUSIVE",
  };
}

export async function postgresCaptureView(root: string, file: string) {
  const guard = await rootGuard(root);
  const raw = await readLocalJson(guard.selected, file, 5 * 1024 * 1024),
    capture = importCatalogCapture(raw.value);
  const projected = projectPostgresCatalog(
    normalizePostgresReviewSnapshot(raw.value),
  );
  await guard.verify();
  if (
    !(await readLocalJson(guard.selected, file, 5 * 1024 * 1024)).bytes.equals(
      raw.bytes,
    )
  )
    throw Error("CATALOG_CHANGED");
  await guard.verify();
  return {
    ...projected,
    normalizedSha256: hash({
      snapshot: capture.snapshot,
      omitted: capture.omitted,
      serverVersionNum: capture.serverVersionNum,
    }),
  };
}
