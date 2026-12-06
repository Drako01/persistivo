import { reviewFlywayDiscoveryLedger } from "../../core/src/flyway-discovery-ledger.js";
import { maxReviewSources } from "../../core/src/review-source-slots.js";
import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import {
  frameworkId,
  frameworkPath,
  frameworks,
  sqlPath,
  type Framework,
  type FrameworkEntry,
} from "../../core/src/framework-manifest.js";
import { inspectFrameworkDependencies } from "../../core/src/framework-dependencies.js";
import {
  compareNativeVersions,
  nativeVersion,
} from "../../core/src/native-framework.js";
import {
  gooseVersion,
  parseGooseDialectSections,
} from "../../core/src/goose-native.js";
import { limits } from "../../core/src/migrations.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import { describeProductEngine } from "../../core/src/product-engine-registry.js";
import { inspectSqlServerFrameworkPhase } from "./sqlserver-framework-phase.js";
import {
  relationalRisks,
  reviewRelationalDependencies,
  type DependencyRef,
} from "../../core/src/relational-risk.js";
import { combineFrameworkDependencies } from "../../core/src/framework-dependency-review.js";
import { collectSqlDependencies } from "./sql-dependencies.js";
import { summarizeGrammar } from "../../core/src/postgres-grammar.js";
import { staticRisks } from "../../core/src/risk-rules.js";
import {
  parseEngineFramework,
  reviewEngineFrameworkLedger,
} from "./engine-framework.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { checkedPath } from "./framework-analysis.js";
import { hash } from "./runtime-preflight.js";
import type { FindingTarget } from "./finding-targets.js";
import { prismaMigrationRoot, readPrismaLock } from "./prisma-lock.js";
import { localPath } from "./local-path.js";

/** Schema 2 binds SQL exports; schema 3 also binds the Prisma provider lock. */
export function parseFrameworkPhaseSelection(input: unknown) {
  const providerBound =
    !!input &&
    typeof input === "object" &&
    "schemaVersion" in input &&
    input.schemaVersion === 3;
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "framework",
    "engine",
    "version",
    "entries",
    ...(providerBound ? ["prismaLockSha256"] : []),
  ]);
  const bound = r.schemaVersion === 2 || providerBound;
  if (providerBound && r.framework !== "prisma")
    throw Error("PRISMA_LOCK_BINDING");
  if (
    (!bound && r.schemaVersion !== 1) ||
    r.kind !== "framework-phase-selection" ||
    !Array.isArray(r.entries) ||
    !r.entries.length ||
    r.entries.length > limits.files
  )
    throw Error("FRAMEWORK_PHASE_SELECTION");
  const entries = r.entries.map((value) => {
    const e = exactRecord(value, [
      "id",
      "up",
      "down",
      "dependsOn",
      "nativeCombined",
      ...(bound ? ["upSha256", "downSha256"] : []),
    ]);
    if (
      typeof e.nativeCombined !== "boolean" ||
      !Array.isArray(e.dependsOn) ||
      e.dependsOn.length > limits.files
    )
      throw Error("FRAMEWORK_PHASE_SELECTION");
    const id = frameworkId(e.id),
      up = sqlPath(e.up),
      down = e.down === null ? null : sqlPath(e.down);
    const upSha256 = bound ? sha256(e.upSha256) : null;
    const downSha256 = bound && down !== null ? sha256(e.downSha256) : null;
    if (bound && down === null && e.downSha256 !== null)
      throw Error("FRAMEWORK_PHASE_BINDING");
    return {
      id,
      up,
      down,
      dependsOn: e.dependsOn.map(frameworkId),
      nativeCombined: e.nativeCombined,
      upSha256,
      downSha256,
    };
  });
  const repeatable = (entry: (typeof entries)[number]) =>
    r.framework === "flyway" &&
    /^R__[A-Za-z0-9_-]+\.sql$/.test(entry.up.split("/").at(-1)!);
  // Repeatables belong to the phase contract, not the legacy version-only
  // manifest. Validate shared engine metadata and IDs through the existing
  // parser without changing its historical native-ledger semantics.
  const versioned = entries.filter((entry) => !repeatable(entry));
  const manifestEntries = entries.map((e) => ({
    id: e.id,
    path: e.up,
    dependsOn: e.dependsOn,
    sha256: "0".repeat(64),
  }));
  const manifest =
    r.engine === "sqlserver"
      ? (() => {
          if (
            typeof r.version !== "string" ||
            typeof r.framework !== "string" ||
            !frameworks.includes(r.framework as Framework)
          )
            throw Error("FRAMEWORK_PHASE_IDENTITY");
          return {
            framework: r.framework as Framework,
            profile: describeProductEngine("sqlserver", r.version),
            entries: manifestEntries,
          };
        })()
      : versioned.length
        ? parseEngineFramework({
            schemaVersion: 1,
            kind: "framework-sql-export",
            framework: r.framework,
            engine: r.engine,
            version: r.version,
            entries: versioned.map((e) => ({
              id: e.id,
              path: e.up,
              dependsOn: e.dependsOn,
              sha256: "0".repeat(64),
            })),
          })
        : (() => {
            if (
              r.framework !== "flyway" ||
              typeof r.version !== "string" ||
              typeof r.engine !== "string"
            )
              throw Error("FRAMEWORK_PHASE_IDENTITY");
            return {
              framework: "flyway" as const,
              profile: resolveEngine(r.engine).describe(r.version),
              entries: manifestEntries,
            };
          })();
  const framework = manifest.framework;
  if (
    new Set(entries.map((e) => e.id.toLowerCase())).size !== entries.length ||
    entries.some((e) => new Set(e.dependsOn).size !== e.dependsOn.length)
  )
    throw Error("FRAMEWORK_PHASE_IDENTITY");
  const paths = entries.flatMap((e) => (e.down ? [e.up, e.down] : [e.up]));
  if (
    paths.length > limits.files ||
    new Set(paths.map((p) => p.toLowerCase())).size !== paths.length
  )
    throw Error("FRAMEWORK_PHASE_PATHS");
  let previousNative: string | undefined;
  let previousRepeatable: string | undefined;
  for (const e of entries) {
    if (repeatable(e)) {
      if (
        e.id !== e.up.split("/").at(-1)!.slice(0, -4) ||
        e.down !== null ||
        e.nativeCombined ||
        (previousRepeatable !== undefined && previousRepeatable >= e.id)
      )
        throw Error("FRAMEWORK_REPEATABLE_IDENTITY");
      previousRepeatable = e.id;
      continue;
    }
    if (previousRepeatable !== undefined) throw Error("FRAMEWORK_NATIVE_ORDER");
    if (
      !frameworkPath(framework, e.up) ||
      (e.nativeCombined && (framework !== "goose" || e.down !== null))
    )
      throw Error("FRAMEWORK_PHASE_IDENTITY");
    if (
      framework === "flyway" ||
      framework === "prisma" ||
      framework === "go-migrate"
    ) {
      if (nativeVersion(framework, e.up) !== e.id)
        throw Error("FRAMEWORK_PHASE_IDENTITY");
      if (framework === "flyway" && e.down !== null) {
        const undo = e.down.split("/").at(-1)!;
        if (
          !/^U[0-9]+(?:[._][0-9]+)*__[A-Za-z0-9_-]+\.sql$/.test(undo) ||
          nativeVersion("flyway", "V" + undo.slice(1)) !== e.id
        )
          throw Error("FRAMEWORK_PHASE_PAIR");
      }
      if (
        framework === "go-migrate" &&
        e.down !== null &&
        e.down !== e.up.replace(/\.up\.sql$/, ".down.sql")
      )
        throw Error("FRAMEWORK_PHASE_PAIR");
    }
    if (framework === "goose" && gooseVersion(e.up) !== e.id)
      throw Error("FRAMEWORK_PHASE_IDENTITY");
    if (["flyway", "prisma", "go-migrate", "goose"].includes(framework)) {
      if (
        previousNative !== undefined &&
        compareNativeVersions(previousNative, e.id) >= 0
      )
        throw Error("FRAMEWORK_NATIVE_ORDER");
      previousNative = e.id;
    }
    if (framework === "typeorm" && !/^[A-Za-z][A-Za-z0-9_]*\d{13}$/.test(e.id))
      throw Error("FRAMEWORK_PHASE_IDENTITY");
  }
  const prismaLockBinding = providerBound
    ? {
        directory: prismaMigrationRoot(entries),
        sha256: r.prismaLockSha256 === null ? null : sha256(r.prismaLockSha256),
      }
    : null;
  return {
    manifest: { ...manifest, entries: manifestEntries },
    framework,
    entries,
    bound,
    prismaLockBinding,
  };
}

/** Review explicitly exported phases without executing SQL. */
export async function reviewFrameworkPhases(
  root: string,
  selection: string,
  ledgerFile?: string,
  onSources?: (targets: readonly (FindingTarget | null)[]) => void,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  if (ledgerFile === selection) throw Error("FRAMEWORK_PHASE_SELECTION");
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, selection, 262144);
  const { manifest, framework, entries, bound, prismaLockBinding } =
    parseFrameworkPhaseSelection(raw.value);
  const verifyPrismaLock = async () => {
    if (!prismaLockBinding) return null;
    await guard.verify();
    const observed = await readPrismaLock(
      guard.selected,
      prismaLockBinding.directory,
      manifest.profile.family,
    );
    if ((observed?.sha256 ?? null) !== prismaLockBinding.sha256)
      throw Error("PRISMA_LOCK_CHANGED");
    await guard.verify();
    return observed;
  };
  const prismaLock = await verifyPrismaLock();
  const adapter =
    manifest.profile.family === "sqlserver"
      ? null
      : resolveEngine(manifest.profile.family);
  const digests = new Map<string, string>();
  const targets: FindingTarget[] = [];
  const upRefs: DependencyRef[] = [],
    downRefs = new Map<number, DependencyRef[]>();
  const unknownUp: number[] = [],
    unknownDown: number[] = [];
  let totalBytes = 0,
    statements = 0,
    findings = 0;
  const load = async (path: string) => {
    await guard.verify();
    const bytes = await readBounded(
      await checkedPath(guard.selected, path),
      limits.bytes - totalBytes,
    );
    totalBytes += bytes.length;
    const digest = hash(bytes);
    digests.set(path, digest);
    return {
      text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        bytes,
      ),
      bytes: bytes.length,
      digest,
      path,
    };
  };
  function inspect(
    source: Awaited<ReturnType<typeof load>>,
    sql: string,
    firstLine: number,
    ordinal: number,
    phase: "up" | "down",
  ) {
    const refs = phase === "up" ? upRefs : ([] as DependencyRef[]);
    let status: string, count: number;
    let risks: readonly {
      id: string;
      severity: string;
      line: number;
      column: number;
    }[];
    let transactions:
      | ReturnType<typeof inspectSqlServerFrameworkPhase>["transactions"]
      | undefined;
    if (adapter) {
      const projection = adapter.inspect(sql);
      collectSqlDependencies(refs, adapter.family, sql, ordinal, projection);
      status = projection.status;
      count = projection.statements.length;
      if (
        status !== "partial" ||
        !count ||
        projection.statements.some((statement) =>
          statement.features?.includes("dependency-scope-unknown"),
        )
      )
        (phase === "up" ? unknownUp : unknownDown).push(ordinal);
      risks =
        adapter.family === "postgresql"
          ? staticRisks(summarizeGrammar(sql), hash(sql))
          : relationalRisks(projection, hash(sql));
    } else {
      const projection = inspectSqlServerFrameworkPhase(sql, ordinal);
      status = projection.status;
      count = projection.statements.length;
      risks = projection.findings;
      transactions = projection.transactions;
      for (const ref of projection.refs) {
        refs.push(ref);
        if (refs.length > 20000) throw Error("DEPENDENCY_LIMIT");
      }
      if (status !== "partial")
        (phase === "up" ? unknownUp : unknownDown).push(ordinal);
    }
    if (phase === "down") downRefs.set(ordinal, refs);
    statements += count;
    findings += risks.length;
    if (statements > 10000 || findings > 20000)
      throw Error("FRAMEWORK_PHASE_LIMIT");
    const rows = risks.map((f) => {
      const sourceIndex = targets.length;
      if (sourceIndex < maxReviewSources)
        targets.push({
          relativePath: source.path,
          sha256: source.digest,
          bytes: source.bytes,
          line: firstLine + f.line - 1,
          column: f.column,
        });
      return {
        id: f.id,
        severity: f.severity,
        line: firstLine + f.line - 1,
        column: f.column,
        sourceIndex: sourceIndex < maxReviewSources ? sourceIndex : null,
      };
    });
    return {
      sourceSha256: source.digest,
      phaseSha256: hash(sql),
      status,
      statements: count,
      findings: rows,
      ...(transactions ? { transactions } : {}),
    };
  }
  const migrations = [];
  const ledgerEntries: FrameworkEntry[] = [];
  for (const [index, e] of entries.entries()) {
    const up = await load(e.up);
    if (bound && e.upSha256 !== up.digest)
      throw Error("FRAMEWORK_SOURCE_CHANGED");
    ledgerEntries.push({
      id: e.id,
      path: e.up,
      sha256: up.digest,
      dependsOn: e.dependsOn,
    });
    let upReview, downReview;
    if (e.nativeCombined) {
      const phases = parseGooseDialectSections(
        up.text,
        adapter?.family ?? "sqlserver",
      );
      const line = (offset: number) =>
        up.text.slice(0, offset).split(/\r\n|\r|\n/).length;
      upReview = inspect(
        up,
        phases.up.text,
        line(phases.up.start),
        index + 1,
        "up",
      );
      downReview = inspect(
        up,
        phases.down.text,
        line(phases.down.start),
        index + 1,
        "down",
      );
    } else {
      if (framework === "goose" && /--\s*\+goose\b/i.test(up.text))
        throw Error("FRAMEWORK_PHASE_COMBINED");
      upReview = inspect(up, up.text, 1, index + 1, "up");
      const down = e.down ? await load(e.down) : null;
      if (bound && down && e.downSha256 !== down.digest)
        throw Error("FRAMEWORK_SOURCE_CHANGED");
      if (down && framework === "goose" && /--\s*\+goose\b/i.test(down.text))
        throw Error("FRAMEWORK_PHASE_COMBINED");
      downReview = down ? inspect(down, down.text, 1, index + 1, "down") : null;
      if (!down) unknownDown.push(index + 1);
    }
    const kind =
      framework === "flyway" && e.id.startsWith("R__")
        ? "repeatable"
        : "versioned";
    migrations.push({
      ordinal: index + 1,
      kind,
      upReview,
      downReview,
      rollback: downReview ? "declared" : "unknown",
    });
  }
  const ledgerInput =
    ledgerFile === undefined
      ? null
      : await readLocalJson(guard.selected, ledgerFile, 262144);
  let ledger = null;
  if (ledgerInput) {
    const wrapper = exactRecord(ledgerInput.value, [
      "schemaVersion",
      "engine",
      "version",
      "ledger",
    ]);
    if (
      wrapper.schemaVersion !== 1 ||
      wrapper.engine !== manifest.profile.family ||
      wrapper.version !== manifest.profile.version
    )
      throw Error("FRAMEWORK_LEDGER_BINDING");
    const kind =
      wrapper.ledger && typeof wrapper.ledger === "object"
        ? (wrapper.ledger as Record<string, unknown>).kind
        : null;
    const repeatables = migrations.some((m) => m.kind === "repeatable");
    if (framework === "flyway" && kind === "flyway-sql-history")
      ledger = reviewFlywayDiscoveryLedger(
        ledgerEntries.map((entry) => entry.path),
        wrapper.ledger,
      );
    else {
      if (repeatables && kind !== "framework-ledger-export")
        throw Error("FRAMEWORK_REPEATABLE_LEDGER_REQUIRED");
      ledger = reviewEngineFrameworkLedger(
        { ...manifest, entries: ledgerEntries },
        wrapper.ledger,
      );
    }
  }
  for (const [path, digest] of digests) {
    await guard.verify();
    if (
      hash(
        await readBounded(
          await checkedPath(guard.selected, path),
          limits.bytes,
        ),
      ) !== sha256(digest)
    )
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if (
    !(await readLocalJson(guard.selected, selection, 262144)).bytes.equals(
      raw.bytes,
    ) ||
    (ledgerFile !== undefined &&
      ledgerInput &&
      !(await readLocalJson(guard.selected, ledgerFile, 262144)).bytes.equals(
        ledgerInput.bytes,
      ))
  )
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  await verifyPrismaLock();
  await guard.verify();
  const dependencies = inspectFrameworkDependencies(ledgerEntries);
  const ordinals = migrations.map((m) => m.ordinal);
  const dependencyAssessment = combineFrameworkDependencies(
    dependencies,
    reviewRelationalDependencies(upRefs, ordinals, unknownUp),
  );
  // Down exports start from a database state not established by static inspection.
  // Review references in reverse migration order, without treating missing baseline
  // objects as proof that a rollback cannot execute.
  const reverseOrdinals = [...ordinals].reverse();
  const rollbackDependencyAssessment = reviewRelationalDependencies(
    reverseOrdinals.flatMap((n) => downRefs.get(n) ?? []),
    reverseOrdinals,
    unknownDown,
  );
  onSources?.(targets);
  return {
    kind: "framework-phase-review",
    framework,
    profile: manifest.profile,
    selectionSha256: hash(raw.bytes),
    ledgerSha256: ledgerInput ? hash(ledgerInput.bytes) : null,
    ledger,
    dependencies,
    dependencyAssessment,
    rollbackDependencyAssessment: {
      ...rollbackDependencyAssessment,
      baseline: "unknown",
      executable: false,
    },
    migrations,
    totalBytes,
    statements,
    findings,
    sourceBound: bound,
    prismaLockBound: prismaLockBinding !== null,
    prismaLock,
    rollbackVerified: false,
    provenance: "declared-unverified",
    verdict: "INCONCLUSIVE",
    executable: false,
  };
}

/** Bind explicit framework exports to their reviewed bytes, without executing SQL. */
export async function previewFrameworkPhaseSelection(
  root: string,
  selection: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, selection, 262144);
  const parsed = parseFrameworkPhaseSelection(raw.value);
  const report = await reviewFrameworkPhases(
    guard.selected,
    selection,
    undefined,
    undefined,
    guard,
  );
  if (report.selectionSha256 !== hash(raw.bytes))
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  const manifest = {
    schemaVersion: parsed.prismaLockBinding ? 3 : 2,
    ...(parsed.prismaLockBinding
      ? { prismaLockSha256: parsed.prismaLockBinding.sha256 }
      : {}),
    kind: "framework-phase-selection",
    framework: parsed.framework,
    engine: parsed.manifest.profile.family,
    version: parsed.manifest.profile.version,
    entries: parsed.entries.map((entry, index) => {
      const migration = report.migrations[index];
      if (!migration) throw Error("FRAMEWORK_SELECTION_CHANGED");
      return {
        id: entry.id,
        up: entry.up,
        down: entry.down,
        dependsOn: entry.dependsOn,
        nativeCombined: entry.nativeCombined,
        upSha256: migration.upReview.sourceSha256,
        downSha256: entry.down
          ? (migration.downReview?.sourceSha256 ?? null)
          : null,
      };
    }),
  };
  parseFrameworkPhaseSelection(manifest);
  await guard.verify();
  const approvalSha256 = hash(
    JSON.stringify({
      action: "create-framework-phase-selection",
      workspaceSha256: guard.identitySha256,
      selectionSha256: report.selectionSha256,
      manifest,
    }),
  );
  return {
    manifest,
    approvalSha256,
    selectionSha256: report.selectionSha256,
    executable: false,
  };
}

/** Only publish a fresh, explicitly approved selection; never overwrite a file. */
export async function publishFrameworkPhaseSelection(
  root: string,
  selection: string,
  approval: string,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const approved = sha256(approval);
  const preview = await previewFrameworkPhaseSelection(
    guard.selected,
    selection,
    guard,
  );
  if (preview.approvalSha256 !== approved)
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  const verifyInputs = async () => {
    if (
      (await previewFrameworkPhaseSelection(guard.selected, selection, guard))
        .approvalSha256 !== approved
    )
      throw Error("FRAMEWORK_SELECTION_CHANGED");
  };
  const { saveNewReviewedConfiguration } = await import(
    "./engine-config-publication.js"
  );
  return saveNewReviewedConfiguration(
    guard.selected,
    "framework-phases.json",
    preview.manifest,
    current,
    guard,
    verifyInputs,
  );
}
