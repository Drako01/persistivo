import { maxReviewSources } from "../../core/src/review-source-slots.js";
import type { FindingTarget } from "./finding-targets.js";
import { readLocalJson } from "./local-file.js";
import { reviewFlywayDiscoveryLedger } from "../../core/src/flyway-discovery-ledger.js";
import { lstat, opendir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  classifyFrameworkPaths,
  discoverableFramework,
} from "../../core/src/framework-discovery.js";
import { sqlPath } from "../../core/src/framework-manifest.js";
import { limits } from "../../core/src/migrations.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import { describeProductEngine } from "../../core/src/product-engine-registry.js";
import { inspectSqlServerFrameworkPhase } from "./sqlserver-framework-phase.js";
import { parseGooseDialectSections } from "../../core/src/goose-native.js";
import { rootGuard } from "./runtime-journal-store.js";
import { checkedPath } from "./framework-analysis.js";
import { readBounded } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { readPrismaLock } from "./prisma-lock.js";

async function inventory(root: string, directory: string, prisma: boolean) {
  sqlPath(directory + "/probe.sql");
  const dir = join(root, directory);
  if ((await realpath(dir)) !== dir || !(await lstat(dir)).isDirectory())
    throw Error("FRAMEWORK_DISCOVERY_PATH");
  const files: string[] = [];
  let lock: string | null = null;
  let visited = 0;
  const prismaDirectories = new Set<string>();
  async function walk(base: string, depth: number) {
    if ((await realpath(join(root, base))) !== join(root, base))
      throw Error("FRAMEWORK_DISCOVERY_PATH");
    const handle = await opendir(join(root, base));
    for await (const entry of handle) {
      if (++visited > 500) throw Error("FRAMEWORK_DISCOVERY_LIMIT");
      if (entry.isSymbolicLink()) throw Error("FRAMEWORK_DISCOVERY_SYMLINK");
      const relative = base + "/" + entry.name;
      if (entry.isDirectory()) {
        if (
          !prisma ||
          depth !== 0 ||
          !/^\d{14}_[A-Za-z0-9_-]+$/.test(entry.name)
        )
          throw Error("FRAMEWORK_DISCOVERY_UNSUPPORTED_DIRECTORY");
        prismaDirectories.add(relative);
        await walk(relative, 1);
      } else if (entry.isFile()) {
        if (prisma && depth === 0 && entry.name === "migration_lock.toml") {
          lock = relative;
          continue;
        }
        if (
          !entry.name.endsWith(".sql") ||
          (prisma && (depth !== 1 || entry.name !== "migration.sql"))
        )
          throw Error("FRAMEWORK_DISCOVERY_UNSUPPORTED_FILE");
        files.push(sqlPath(relative));
        if (files.length > limits.files)
          throw Error("FRAMEWORK_DISCOVERY_LIMIT");
      } else throw Error("FRAMEWORK_DISCOVERY_UNSAFE_FILE");
    }
  }
  await walk(directory, 0);
  if (
    prisma &&
    [...prismaDirectories].some((d) => !files.includes(d + "/migration.sql"))
  )
    throw Error("FRAMEWORK_DISCOVERY_EMPTY_REVISION");
  return { files: files.sort(), lock };
}

export { parsePrismaMigrationProvider } from "./prisma-lock.js";
export async function discoverFramework(
  root: string,
  frameworkInput: unknown,
  engine: string,
  version: string,
  directory: string,
  onSources?: (targets: readonly FindingTarget[]) => void,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const framework = discoverableFramework(frameworkInput);
  const adapter = engine === "sqlserver" ? null : resolveEngine(engine);
  const profile = adapter
    ? adapter.describe(version)
    : describeProductEngine("sqlserver", version);
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== resolve(root)) throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const inventoryBefore = await inventory(
    guard.selected,
    directory,
    framework === "prisma",
  );
  const plan = classifyFrameworkPaths(framework, inventoryBefore.files);
  const prismaLock =
    framework === "prisma"
      ? await readPrismaLock(guard.selected, directory, profile.family)
      : null;
  if (
    framework === "prisma" &&
    Boolean(inventoryBefore.lock) !== Boolean(prismaLock)
  )
    throw Error("FRAMEWORK_INVENTORY_CHANGED");
  const targets: FindingTarget[] = [];
  let totalBytes = 0,
    statements = 0;
  const digests = new Map<string, string>();
  const read = async (file: string) => {
    await guard.verify();
    const bytes = await readBounded(
      await checkedPath(guard.selected, file),
      limits.bytes - totalBytes,
    );
    totalBytes += bytes.length;
    const digest = hash(bytes);
    digests.set(file, digest);
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    return { digest, text, file, bytes: bytes.length };
  };
  const summarize = (
    text: string,
    sha256: string,
    firstLine: number,
    source: Awaited<ReturnType<typeof read>>,
  ) => {
    const inspection = adapter
      ? adapter.inspect(text)
      : inspectSqlServerFrameworkPhase(text, 1);
    statements += inspection.statements.length;
    if (statements > 10000) throw Error("FRAMEWORK_DISCOVERY_LIMIT");
    return {
      sha256,
      firstLine,
      status: inspection.status,
      statements: inspection.statements.length,
      spans: inspection.statements.map((s) => {
        const line = firstLine + s.line - 1,
          sourceIndex =
            targets.length < maxReviewSources ? targets.length : null;
        if (sourceIndex !== null)
          targets.push({
            relativePath: source.file,
            sha256: source.digest,
            bytes: source.bytes,
            line,
            column: s.column,
          });
        return { kind: s.kind, line, column: s.column, sourceIndex };
      }),
    };
  };
  const migrations = [];
  for (const migration of plan.migrations) {
    const up = await read(migration.up);
    if (migration.combined) {
      const sections = parseGooseDialectSections(
        up.text,
        adapter?.family ?? "sqlserver",
      );
      const downStart = up.text.length - sections.down.text.length;
      // Up's actual offset is immediately following its native directive.
      const upOffset = up.text.indexOf("-- +goose Up") + "-- +goose Up".length;
      const line = (offset: number) =>
        up.text.slice(0, offset).split(/\r\n|\r|\n/).length;
      migrations.push({
        ...migration,
        sourceSha256: up.digest,
        upReview: summarize(
          sections.up.text,
          hash(sections.up.text),
          line(upOffset),
          up,
        ),
        downReview: summarize(
          sections.down.text,
          hash(sections.down.text),
          line(downStart),
          up,
        ),
      });
      continue;
    }
    const down = migration.down ? await read(migration.down) : null;
    migrations.push({
      ...migration,
      sourceSha256: up.digest,
      upReview: summarize(up.text, up.digest, 1, up),
      downReview: down ? summarize(down.text, down.digest, 1, down) : null,
    });
  }
  for (const [file, digest] of digests) {
    await guard.verify();
    if (
      hash(
        await readBounded(
          await checkedPath(guard.selected, file),
          limits.bytes,
        ),
      ) !== digest
    )
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if (
    JSON.stringify(
      await inventory(guard.selected, directory, framework === "prisma"),
    ) !== JSON.stringify(inventoryBefore)
  )
    throw Error("FRAMEWORK_INVENTORY_CHANGED");
  if (
    framework === "prisma" &&
    JSON.stringify(
      await readPrismaLock(guard.selected, directory, profile.family),
    ) !== JSON.stringify(prismaLock)
  )
    throw Error("FRAMEWORK_INVENTORY_CHANGED");
  await guard.verify();
  onSources?.(targets);
  // Preserve repeatables in their native ordering; no inverse is inferred.
  const phaseSelection = {
    schemaVersion: framework === "prisma" ? 3 : 2,
    ...(framework === "prisma"
      ? { prismaLockSha256: prismaLock?.sha256 ?? null }
      : {}),
    kind: "framework-phase-selection",
    framework,
    engine: profile.family,
    version: profile.version,
    entries: migrations.map((m) => ({
      id: m.id,
      up: m.up,
      down: m.down,
      dependsOn: [],
      nativeCombined: m.combined,
      upSha256: m.sourceSha256,
      downSha256: m.down ? (m.downReview?.sha256 ?? null) : null,
    })),
  };
  return {
    kind: "framework-discovery-review",
    framework,
    profile,
    migrations,
    phaseSelection,
    prismaLock,
    gaps: plan.gaps,
    totalBytes,
    statements,
    provenance: "local-declared",
    verdict: "INCONCLUSIVE",
    executable: false,
  };
}

export async function discoverFlywayWithLedger(
  root: string,
  engine: string,
  version: string,
  directory: string,
  ledgerFile: string,
  onSources?: (targets: readonly FindingTarget[]) => void,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== resolve(root)) throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const input = await readLocalJson(guard.selected, ledgerFile, 262144);
  let targets: readonly FindingTarget[] = [];
  const discovery = await discoverFramework(
    guard.selected,
    "flyway",
    engine,
    version,
    directory,
    (value) => {
      targets = value;
    },
    guard,
  );
  const ledger = reviewFlywayDiscoveryLedger(
    discovery.migrations.map((m) => m.up),
    input.value,
  );
  const again = await discoverFramework(
    guard.selected,
    "flyway",
    engine,
    version,
    directory,
    undefined,
    guard,
  );
  if (
    JSON.stringify(discovery) !== JSON.stringify(again) ||
    !(await readLocalJson(guard.selected, ledgerFile, 262144)).bytes.equals(
      input.bytes,
    )
  )
    throw Error("FRAMEWORK_LEDGER_CHANGED");
  await guard.verify();
  onSources?.(targets);
  return { ...discovery, ledger, ledgerSha256: hash(input.bytes) };
}

export type NativeDiscoverySelection = {
  framework: string;
  engine: string;
  version: string;
  directory: string;
  ledger?: string;
};

/** Same review and create-only approval protocol for CLI and editor. */
export async function previewNativeDiscovery(
  root: string,
  input: NativeDiscoverySelection,
  onSources?: (targets: readonly FindingTarget[]) => void,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== resolve(root)) throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  if (input.ledger !== undefined && input.framework !== "flyway")
    throw Error("FRAMEWORK_LEDGER_BINDING");
  const report =
    input.ledger === undefined
      ? await discoverFramework(
          guard.selected,
          input.framework,
          input.engine,
          input.version,
          input.directory,
          onSources,
          guard,
        )
      : await discoverFlywayWithLedger(
          guard.selected,
          input.engine,
          input.version,
          input.directory,
          input.ledger,
          onSources,
          guard,
        );
  const { parseFrameworkPhaseSelection } = await import(
    "./framework-phase-review.js"
  );
  parseFrameworkPhaseSelection(report.phaseSelection);
  await guard.verify();
  const approvalSha256 = hash(
    JSON.stringify({
      action: "create-native-framework-phases",
      workspaceSha256: guard.identitySha256,
      selection: input,
      report,
    }),
  );
  return { report, approvalSha256, executable: false as const };
}

export async function publishNativeDiscovery(
  root: string,
  input: NativeDiscoverySelection,
  approval: string,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
  if (!/^[a-f0-9]{64}$/.test(approval))
    throw Error("FRAMEWORK_DISCOVERY_APPROVAL");
  const preview = await previewNativeDiscovery(root, input, undefined, guard);
  if (preview.approvalSha256 !== approval)
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  const verifyInputs = async () => {
    if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
    if (
      (await previewNativeDiscovery(root, input, undefined, guard))
        .approvalSha256 !== approval
    )
      throw Error("FRAMEWORK_SELECTION_CHANGED");
  };
  const { saveNewReviewedConfiguration } = await import(
    "./engine-config-publication.js"
  );
  return saveNewReviewedConfiguration(
    guard.selected,
    "framework-phases.json",
    preview.report.phaseSelection,
    current,
    guard,
    verifyInputs,
  );
}
