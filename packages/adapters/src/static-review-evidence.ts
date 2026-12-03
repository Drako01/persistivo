import { createHash } from "node:crypto";
import { normalizePostgresReviewSnapshot } from "../../core/src/catalog-capture.js";
import { catalogDependencies as postgresDependencies } from "../../core/src/dependencies.js";
import { parseEngineProjectConfig } from "../../core/src/engine-project-config.js";
import { orderMigrations } from "../../core/src/migrations.js";
import { compareLedger, type LedgerEntry } from "../../core/src/ledger.js";
import { parseLedger } from "../../core/src/ledger-input.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import {
  catalogDependencies,
  compareRelationalCatalogs,
  parseRelationalCatalog,
} from "../../core/src/relational-catalog.js";
import { compareSchemas } from "../../core/src/schema-diff.js";
import { readLocalJson } from "./local-file.js";
import {
  projectPostgresDrift,
  projectPostgresCatalog,
} from "./postgres-catalog-view.js";
import type { rootGuard } from "./runtime-journal-store.js";
import { snapshotSource } from "./snapshot-source.js";
import { maxReviewSources } from "../../core/src/review-source-slots.js";
import type { FindingTarget } from "./finding-targets.js";

const hash = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const limit = 1024 * 1024;
type Project = ReturnType<typeof parseEngineProjectConfig>;
type Selection = { ledger: string; before: string; after: string };

export function staticReviewFilename(v: unknown): string {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,80}\.json$/.test(v))
    throw Error("STATIC_REVIEW_INPUT");
  return v;
}

export function verifyStaticReviewFiles(
  file: string,
  selection: Selection,
  policy?: string,
) {
  const names = [
    file,
    ...Object.values(selection),
    ...(policy ? [policy] : []),
  ];
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length)
    throw Error("STATIC_REVIEW_DUPLICATE_INPUT");
}

export function parseStaticReviewSelection(input: unknown): Selection {
  const e = exactRecord(input, ["ledger", "before", "after"]);
  const filename = staticReviewFilename;
  const evidence = {
    ledger: filename(e.ledger),
    before: filename(e.before),
    after: filename(e.after),
  };
  if (new Set(Object.values(evidence).map((v) => v.toLowerCase())).size !== 3)
    throw Error("STATIC_REVIEW_DUPLICATE_INPUT");
  return evidence;
}

// V2 is accepted only by offline static review, not runtime planning.
export function parseStaticReviewConfig(input: unknown): {
  project: Project;
  evidence: Selection | null;
  policy: string | null;
} {
  if (
    !input ||
    typeof input !== "object" ||
    (input as { schemaVersion?: unknown }).schemaVersion !== 2
  )
    return {
      project: parseEngineProjectConfig(input),
      evidence: null,
      policy: null,
    };
  const r = exactRecord(input, [
    "schemaVersion",
    "engine",
    "version",
    "directory",
    "mode",
    "evidence",
    ...(Object.hasOwn(input, "policy") ? ["policy"] : []),
  ]);
  const evidence = parseStaticReviewSelection(r.evidence);
  const policy = r.policy == null ? null : staticReviewFilename(r.policy);
  return {
    project: parseEngineProjectConfig({
      schemaVersion: 1,
      engine: r.engine,
      version: r.version,
      directory: r.directory,
      mode: r.mode,
    }),
    evidence,
    policy,
  };
}

type Profile = Pick<Project, "engine" | "version">;
type LedgerSummary = {
  ledgerCounts: Record<string, number>;
  ledgerIssues: number;
  ledgerDetails: object;
};

export function reviewDeclaredLedger(
  project: Profile,
  migrations: readonly LedgerEntry[],
  input: unknown,
): LedgerSummary {
  const r = exactRecord(input, [
    "schemaVersion",
    "family",
    "version",
    "entries",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.family !== project.engine ||
    r.version !== project.version
  )
    throw Error("ENGINE_LEDGER_BINDING");
  const comparison = compareLedger(
    migrations,
    parseLedger({ schemaVersion: 1, entries: r.entries }),
  );
  const ledgerCounts: Record<string, number> = {};
  for (const finding of comparison.findings)
    ledgerCounts[finding.code] = (ledgerCounts[finding.code] ?? 0) + 1;
  ledgerCounts.LOCAL_GAPS = comparison.localGaps.length;
  ledgerCounts.LEDGER_GAPS = comparison.ledgerGaps.length;
  const ledgerIssues = Object.values(ledgerCounts).reduce((a, b) => a + b, 0);
  return {
    ledgerCounts,
    ledgerIssues,
    ledgerDetails: {
      kind: "declared-directory-ledger",
      coverage: "legacy-unverified",
      completeHistory: false,
      findings: comparison.findings.map(({ code, name }) => ({
        code,
        ordinal: orderMigrations([name]).files[0]!.ordinal,
      })),
      localGaps: comparison.localGaps,
      ledgerGaps: comparison.ledgerGaps,
    },
  };
}

export async function readStaticReviewEvidence<T extends LedgerSummary>(
  guard: Awaited<ReturnType<typeof rootGuard>>,
  project: Profile,
  selection: Selection,
  reviewLedger: (input: unknown) => T,
) {
  const inputs = await Promise.all(
    [selection.ledger, selection.before, selection.after].map(async (file) => {
      await guard.verify();
      const maxBytes =
        project.engine === "postgresql" && file !== selection.ledger
          ? 5 * limit
          : limit;
      const raw = await readLocalJson(guard.selected, file, maxBytes);
      return {
        file,
        value: raw.value,
        sha256: hash(raw.bytes),
        bytes: raw.bytes.length,
        maxBytes,
      };
    }),
  );
  const [ledger, before, after] = [inputs[0]!, inputs[1]!, inputs[2]!];
  const ledgerReview = reviewLedger(ledger.value);
  const { ledgerCounts, ledgerIssues } = ledgerReview;
  let comparable: boolean;
  let fingerprintBound: boolean;
  let changes: number;
  let unknownChanges: number;
  let catalogUnresolved: number;
  let catalogCycles: number;
  let drift:
    | ReturnType<typeof projectPostgresDrift>
    | ReturnType<typeof compareRelationalCatalogs>;
  type CatalogGraph = {
    objects: readonly { key: string; dependencies: readonly string[] }[];
    dependencyIssues?: readonly { from: string; to: string; status: string }[];
  };
  let catalogs: { before: CatalogGraph; after: CatalogGraph };
  const postgresGraph = (
    snapshot: ReturnType<typeof normalizePostgresReviewSnapshot>,
  ): CatalogGraph => {
    const projected = projectPostgresCatalog(snapshot);
    return {
      objects: projected.objects.map(({ key, dependencies }) => ({
        key,
        dependencies,
      })),
      dependencyIssues: projected.dependencyIssues,
    };
  };
  const relationalGraph = (
    snapshot: ReturnType<typeof parseRelationalCatalog>,
  ): CatalogGraph => ({
    objects: snapshot.objects.map(({ key, dependencies }) => ({
      key,
      dependencies,
    })),
  });
  if (project.engine === "postgresql") {
    const a = normalizePostgresReviewSnapshot(before.value),
      b = normalizePostgresReviewSnapshot(after.value);
    if (
      a.engine.version !== project.version ||
      b.engine.version !== project.version
    )
      throw Error("STATIC_REVIEW_CATALOG_BINDING");
    const diff = compareSchemas(a, b);
    const first = postgresDependencies(a),
      second = postgresDependencies(b);
    drift = projectPostgresDrift(diff);
    catalogs = { before: postgresGraph(a), after: postgresGraph(b) };
    fingerprintBound = !!a.sourceSha256 && a.sourceSha256 === b.sourceSha256;
    comparable = diff.comparable && fingerprintBound;
    changes = diff.differences.length;
    unknownChanges = diff.differences.filter(
      (d) => d.certainty === "unknown",
    ).length;
    catalogUnresolved = first.unresolved + second.unresolved;
    catalogCycles = first.cycles.flat().length + second.cycles.flat().length;
  } else {
    const a = parseRelationalCatalog(before.value),
      b = parseRelationalCatalog(after.value);
    if (
      a.family !== project.engine ||
      b.family !== project.engine ||
      a.version !== project.version ||
      b.version !== project.version
    )
      throw Error("STATIC_REVIEW_CATALOG_BINDING");
    const diff = compareRelationalCatalogs(before.value, after.value);
    const first = catalogDependencies(a),
      second = catalogDependencies(b);
    drift = diff;
    catalogs = { before: relationalGraph(a), after: relationalGraph(b) };
    comparable = diff.comparable;
    fingerprintBound = a.sourceSha256 === b.sourceSha256;
    changes = diff.changes.length + diff.componentChanges.length;
    unknownChanges = [...diff.changes, ...diff.componentChanges].filter(
      (d) => d.certainty === "unknown",
    ).length;
    catalogUnresolved = first.unresolved.length + second.unresolved.length;
    catalogCycles = first.cycles.length + second.cycles.length;
  }
  const reasons: string[] = [];
  if (ledgerIssues) reasons.push("LEDGER_REVIEW_REQUIRED");
  if (!comparable || !fingerprintBound) reasons.push("CATALOG_NOT_COMPARABLE");
  if (changes) reasons.push("DRIFT_REVIEW_REQUIRED");
  if (catalogUnresolved || catalogCycles)
    reasons.push("CATALOG_DEPENDENCIES_UNRESOLVED");
  // Declared metadata cannot prove absence of runtime drift or omissions.
  reasons.push("DECLARED_METADATA_ONLY");
  const evidence = {
    kind: "integrated-static-review" as const,
    ledgerSha256: ledger.sha256,
    beforeSha256: before.sha256,
    afterSha256: after.sha256,
    ledgerCounts,
    ledgerIssues,
    ledgerDetails: ledgerReview.ledgerDetails,
    drift,
    catalogs,
    comparable,
    fingerprintBound,
    changes,
    unknownChanges,
    catalogUnresolved,
    catalogCycles,
    reasons,
    executable: false as const,
    release: "INCONCLUSIVE" as const,
  };
  const verify = async () => {
    for (const input of inputs) {
      await guard.verify();
      const current = await readLocalJson(
        guard.selected,
        input.file,
        input.maxBytes,
      );
      if (hash(current.bytes) !== input.sha256)
        throw Error("STATIC_REVIEW_INPUT_CHANGED");
    }
    await guard.verify();
  };
  await verify();
  const snapshots = [
    snapshotSource(before.file, "before", before.sha256, before.bytes),
    snapshotSource(after.file, "after", after.sha256, after.bytes),
  ];
  return { evidence, verify, ledgerReview, snapshots };
}

/** Append private snapshot capabilities after the existing SQL finding and edge slots. */
export function appendStaticReviewSources(
  existing: readonly (FindingTarget | null)[],
  snapshots: readonly ReturnType<typeof snapshotSource>[],
) {
  const targets = [...existing].slice(0, maxReviewSources);
  const driftSources = snapshots.map(({ summary, target }) => {
    const sourceIndex =
      targets.length < maxReviewSources ? targets.length : null;
    if (sourceIndex !== null) targets.push(target);
    return { ...summary, sourceIndex };
  });
  return { targets, driftSources };
}
