import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { lstat, realpath } from "node:fs/promises";
import {
  relationalRisks,
  reviewRelationalDependencies,
  type DependencyRef,
} from "../../core/src/relational-risk.js";
import { summarizeGrammar } from "../../core/src/postgres-grammar.js";
import { staticRisks } from "../../core/src/risk-rules.js";
import { riskGuidance } from "../../core/src/risk-guidance.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import { orderMigrations, limits } from "../../core/src/migrations.js";
import { readBounded } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { opendir } from "node:fs/promises";

export async function analyzeEngineDirectory(
  root: string,
  family: string,
  version: string,
  directory: string,
) {
  const { report } = await readEngineDirectoryReview(
    root,
    family,
    version,
    directory,
  );
  return report;
}

// The verifier is a local closure and never serialized into a review or capability.
export async function readEngineDirectoryReview(
  root: string,
  family: string,
  version: string,
  directory: string,
) {
  const adapter = resolveEngine(family),
    profile = adapter.describe(version);
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(directory))
    throw Error("INVALID_DIRECTORY");
  const project = await rootGuard(resolve(root)),
    folder = await rootGuard(join(project.selected, directory));
  const list = async () => {
    await project.verify();
    await folder.verify();
    let entries = 0;
    const names: string[] = [];
    for await (const e of await opendir(folder.selected)) {
      if (++entries > limits.entries) throw Error("ENTRY_LIMIT");
      if (!/\.sql$/i.test(e.name)) continue;
      if (!e.isFile() || e.isSymbolicLink()) throw Error("UNSAFE_FILE");
      names.push(e.name);
      if (names.length > limits.files) throw Error("FILE_LIMIT");
    }
    await folder.verify();
    await project.verify();
    return names.sort();
  };
  const names = await list(),
    order = orderMigrations(names);
  let totalBytes = 0,
    totalStatements = 0,
    totalFindings = 0;
  const refs: DependencyRef[] = [];
  const migrations = [];
  for (const item of order.files) {
    const path = join(folder.selected, item.name);
    if ((await realpath(path)) !== path || !(await lstat(path)).isFile())
      throw Error("UNSAFE_FILE");
    const data = await readBounded(path, limits.bytes - totalBytes);
    totalBytes += data.length;
    const digest = createHash("sha256").update(data).digest("hex");
    const sql = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(data),
      inspection = adapter.inspect(sql);
    const findings =
      family === "postgresql"
        ? staticRisks(summarizeGrammar(sql), digest)
        : relationalRisks(inspection, digest);
    totalFindings += findings.length;
    if (totalFindings > 20000) throw Error("FINDING_LIMIT");
    for (const [i, statement] of inspection.statements.entries())
      for (const ref of statement.references ?? []) {
        // Quoted and unquoted spellings are deliberately distinct until catalog case-folding is verified.
        const key = createHash("sha256")
          .update(
            JSON.stringify([family, sql.slice(ref.span.start, ref.span.end)]),
          )
          .digest("hex");
        refs.push({
          key,
          role: ref.role,
          ordinal: item.ordinal,
          statement: i + 1,
        });
        if (refs.length > 20000) throw Error("DEPENDENCY_LIMIT");
      }
    totalStatements += inspection.statements.length;
    if (totalStatements > 10000) throw Error("ANALYSIS_LIMIT");
    migrations.push({
      name: item.name,
      relativePath: directory + "/" + item.name,
      ordinal: item.ordinal,
      sha256: digest,
      bytes: data.length,
      inspection,
      findings,
      reviewChecks: [...new Set(findings.flatMap((f) => riskGuidance(f.id)))],
    });
  }
  const verify = async () => {
    if (JSON.stringify(await list()) !== JSON.stringify(names))
      throw Error("SOURCE_SET_CHANGED");
    for (const [i, item] of order.files.entries()) {
      await folder.verify();
      const path = join(folder.selected, item.name),
        prior = migrations[i]!;
      if (
        (await realpath(path)) !== path ||
        createHash("sha256")
          .update(await readBounded(path, prior.bytes))
          .digest("hex") !== prior.sha256
      )
        throw Error("SOURCE_CHANGED");
    }
    if (JSON.stringify(await list()) !== JSON.stringify(names))
      throw Error("SOURCE_SET_CHANGED");
  };
  await verify();
  const report = {
    schemaVersion: 1,
    profile,
    totalBytes,
    totalStatements,
    totalFindings,
    duplicates: order.duplicates,
    gaps: order.gaps,
    migrations,
    dependencies: reviewRelationalDependencies(
      refs,
      order.files.map((file) => file.ordinal),
      migrations
        .filter(
          (m) =>
            m.inspection.status !== "partial" ||
            m.inspection.statements.length === 0,
        )
        .map((m) => m.ordinal),
    ),
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
  return { report, verify };
}
