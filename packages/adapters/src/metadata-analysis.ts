import { createHash } from "node:crypto";
import { normalizePostgresReviewSnapshot } from "../../core/src/catalog-capture.js";
import { compareSchemas } from "../../core/src/schema-diff.js";
import { projectPostgresDrift } from "./postgres-drift-projection.js";
import { catalogDependencies } from "../../core/src/dependencies.js";
import { compareLedger } from "../../core/src/ledger.js";
import { parseLedger } from "../../core/src/ledger-input.js";
import { parseProjectConfig } from "../../core/src/project-config.js";
import { readLocalJson } from "./local-file.js";
import { discover } from "./discovery.js";
import { rootGuard } from "./runtime-journal-store.js";

const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export async function loadProject(root: string, config: string) {
  const raw = await readLocalJson(root, config, 16384);
  return {
    config: parseProjectConfig(raw.value),
    configSha256: digest(raw.bytes),
  };
}
export async function analyzeProject(root: string, config: string) {
  const project = await loadProject(root, config);
  const report = await discover(
    root,
    project.config.directory,
    project.config.version,
  );
  const current = await loadProject(root, config);
  if (current.configSha256 !== project.configSha256)
    throw new Error("CONFIG_CHANGED");
  return { project, report };
}
export async function loadCatalog(root: string, file: string) {
  const raw = await readLocalJson(root, file, 5 * 1024 * 1024);
  const snapshot = normalizePostgresReviewSnapshot(raw.value);
  return {
    snapshot,
    inputSha256: digest(raw.bytes),
    inputBytes: raw.bytes.length,
    normalizedSha256: digest(JSON.stringify(snapshot)),
  };
}
export async function verifyCatalogInputs(
  guard: Awaited<ReturnType<typeof rootGuard>>,
  inputs: readonly { file: string; inputSha256: string }[],
) {
  for (const input of inputs) {
    await guard.verify();
    if (
      digest(
        (await readLocalJson(guard.selected, input.file, 5 * 1024 * 1024))
          .bytes,
      ) !== input.inputSha256
    )
      throw Error("CATALOG_CHANGED");
  }
  await guard.verify();
}
// Redacted summaries deliberately omit identifiers, paths, metadata values and raw input.
export async function catalogSummary(root: string, file: string) {
  const guard = await rootGuard(root);
  const c = await loadCatalog(guard.selected, file);
  const graph = catalogDependencies(c.snapshot);
  await verifyCatalogInputs(guard, [{ file, inputSha256: c.inputSha256 }]);
  return {
    kind: "declared-catalog",
    inputSha256: c.inputSha256,
    normalizedSha256: c.normalizedSha256,
    version: c.snapshot.engine.version,
    tables: c.snapshot.tables.length,
    columns: c.snapshot.tables.reduce((n, t) => n + t.columns.length, 0),
    constraints: c.snapshot.tables.reduce(
      (n, t) => n + t.constraints.length,
      0,
    ),
    indexes: c.snapshot.tables.reduce((n, t) => n + t.indexes.length, 0),
    dependencies: graph.edges.length,
    unresolved: graph.unresolved,
    cycleOrBlocked: graph.cycleOrBlocked.length,
    cycleGroups: graph.cycles.length,
    cycleDependents: graph.cycleDependents.length,
    unresolvedDependents: graph.unresolvedDependents.length,
    verdict: "INCONCLUSIVE",
    limitations: c.snapshot.omissions,
  };
}
export async function schemaSummary(
  root: string,
  before: string,
  after: string,
) {
  const guard = await rootGuard(root),
    a = await loadCatalog(guard.selected, before),
    b = await loadCatalog(guard.selected, after),
    diff = compareSchemas(a.snapshot, b.snapshot);
  await verifyCatalogInputs(guard, [
    { file: before, inputSha256: a.inputSha256 },
    { file: after, inputSha256: b.inputSha256 },
  ]);
  return {
    kind: "declared-schema-comparison",
    beforeSha256: a.normalizedSha256,
    afterSha256: b.normalizedSha256,
    ...projectPostgresDrift(diff),
    driftSources: [
      { role: "before", sha256: a.inputSha256, bytes: a.inputBytes },
      { role: "after", sha256: b.inputSha256, bytes: b.inputBytes },
    ],
    counts: {
      "metadata-changed": diff.differences.filter(
        (d) => d.kind === "metadata-changed",
      ).length,
      "only-before": diff.differences.filter((d) => d.kind === "only-before")
        .length,
      "only-after": diff.differences.filter((d) => d.kind === "only-after")
        .length,
    },
    verdict: diff.verdict,
    limitations: diff.limitations,
  };
}
export async function ledgerSummary(
  root: string,
  config: string,
  file: string,
) {
  const raw = await readLocalJson(root, file);
  const ledger = parseLedger(raw.value);
  const { report } = await analyzeProject(root, config);
  const result = compareLedger(report.migrations, ledger);
  if (digest((await readLocalJson(root, file)).bytes) !== digest(raw.bytes))
    throw Error("LEDGER_CHANGED");
  const counts: Record<string, number> = {};
  for (const finding of result.findings)
    counts[finding.code] = (counts[finding.code] ?? 0) + 1;
  return {
    kind: "declared-ledger-comparison",
    ledgerSha256: digest(raw.bytes),
    counts,
    localGaps: result.localGaps,
    ledgerGaps: result.ledgerGaps,
    verdict: result.verdict,
    writes: result.writes,
  };
}
