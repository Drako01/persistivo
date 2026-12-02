import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import {
  parseProjectIndex,
  parseRetentionPolicy,
  planRetention,
} from "../../core/src/project-index.js";
import { compareMigrationVersions } from "../../core/src/native-framework.js";
import {
  frameworkId,
  parseFrameworkManifest,
} from "../../core/src/framework-manifest.js";
import { readLocalJson, readBounded } from "./local-file.js";
import { limits } from "../../core/src/migrations.js";
import { rootGuard } from "./runtime-journal-store.js";
import { analyzeFramework, checkedPath } from "./framework-analysis.js";
import { runtimeHistory } from "./runtime-evidence-store.js";
import { hash } from "./runtime-preflight.js";
async function index(root: string, file: string) {
  const guard = await rootGuard(root),
    raw = await readLocalJson(guard.selected, file, 262144),
    projects = parseProjectIndex(raw.value),
    digest = hash(raw.bytes);
  const verify = async () => {
    await guard.verify();
    if (
      hash((await readLocalJson(guard.selected, file, 262144)).bytes) !== digest
    )
      throw Error("PROJECT_INDEX_CHANGED");
  };
  const resolveProject = async (id: string) => {
    const p = projects.find((p) => p.id === frameworkId(id));
    if (!p) throw Error("UNKNOWN_PROJECT");
    let directory = guard.selected;
    for (const part of p.directory.split("/")) {
      directory = join(directory, part);
      const s = await lstat(directory);
      if (
        !s.isDirectory() ||
        s.isSymbolicLink() ||
        (await realpath(directory)) !== directory
      )
        throw Error("UNSAFE_PROJECT_DIRECTORY");
    }
    const projectGuard = await rootGuard(directory);
    const raw = await readLocalJson(directory, p.manifest, 262144),
      report = await analyzeFramework(directory, p.manifest);
    if (hash(raw.bytes) !== report.inputSha256)
      throw Error("PROJECT_MANIFEST_CHANGED");
    await projectGuard.verify();
    await verify();
    const manifest = parseFrameworkManifest(raw.value);
    const verifyProject = async () => {
      await projectGuard.verify();
      if (
        hash((await readLocalJson(directory, p.manifest, 262144)).bytes) !==
        report.inputSha256
      )
        throw Error("PROJECT_MANIFEST_CHANGED");
      for (const e of manifest.entries)
        if (
          hash(
            await readBounded(
              await checkedPath(directory, e.path),
              limits.bytes,
            ),
          ) !== e.sha256
        )
          throw Error("PROJECT_SOURCE_CHANGED");
      await projectGuard.verify();
    };
    return { manifest, report, verify: verifyProject };
  };
  return { projects, digest, verify, resolveProject };
}
export async function reviewIndexedProject(
  root: string,
  file: string,
  id: string,
) {
  const i = await index(root, file),
    p = await i.resolveProject(id);
  return {
    kind: "indexed-project-review",
    indexSha256: i.digest,
    projectOrdinal: i.projects.findIndex((p) => p.id === id) + 1,
    projectCount: i.projects.length,
    manifestSha256: p.report.inputSha256,
    files: p.report.files.length,
    statements: p.report.analysis.statements,
    blocked: p.report.dependencies.blocked.length,
    executable: false,
    verdict: "INCONCLUSIVE",
  } as const;
}
export async function compareIndexedProjects(
  root: string,
  file: string,
  pair: string,
) {
  const parts = pair.split(":");
  if (parts.length !== 2 || parts[0] === parts[1])
    throw Error("INVALID_PROJECT_PAIR");
  const i = await index(root, file),
    a = await i.resolveProject(parts[0]!),
    b = await i.resolveProject(parts[1]!);
  await a.verify();
  await b.verify();
  await i.verify();
  return {
    ...compareMigrationVersions(a.manifest, b.manifest),
    indexSha256: i.digest,
    beforeSha256: a.report.inputSha256,
    afterSha256: b.report.inputSha256,
  };
}
export async function retentionReview(root: string, file: string) {
  const { selected, verify } = await rootGuard(root),
    raw = await readLocalJson(selected, file, 8192),
    policy = parseRetentionPolicy(raw.value);
  const history = await runtimeHistory(selected);
  if (
    hash((await readLocalJson(selected, file, 8192)).bytes) !== hash(raw.bytes)
  )
    throw Error("RETENTION_POLICY_CHANGED");
  await verify();
  return {
    ...planRetention(history.runs, policy),
    policySha256: hash(raw.bytes),
  };
}

// The index itself is explicit selection. Review every project once; do not hide
// unavailable roots as a successful aggregate or return their raw paths.
export async function reviewProjectPortfolio(root: string, file: string) {
  const i = await index(root, file),
    rows: (
      | {
          ordinal: number;
          status: "REVIEWED";
          manifestSha256: string;
          reportSha256: string;
          files: number;
          bytes: number;
          statements: number;
          unknown: number;
          critical: number;
          high: number;
          blocked: number;
        }
      | { ordinal: number; status: "UNAVAILABLE" }
    )[] = [],
    verifiers: { ordinal: number; verify: () => Promise<void> }[] = [];
  let bytes = 0,
    files = 0,
    statements = 0;
  for (const [n, p] of i.projects.entries()) {
    let result: Awaited<ReturnType<typeof i.resolveProject>>;
    try {
      result = await i.resolveProject(p.id);
    } catch {
      rows.push({ ordinal: n + 1, status: "UNAVAILABLE" });
      continue;
    }
    const r = result.report;
    bytes += r.totalBytes;
    files += r.files.length;
    statements += r.analysis.statements;
    if (
      bytes > limits.bytes * 4 ||
      files > limits.files * 4 ||
      statements > 20000
    )
      throw Error("PORTFOLIO_LIMIT");
    rows.push({
      ordinal: n + 1,
      status: "REVIEWED",
      manifestSha256: r.inputSha256,
      reportSha256: r.reportSha256,
      files: r.files.length,
      bytes: r.totalBytes,
      statements: r.analysis.statements,
      unknown: r.analysis.unknownFiles,
      critical: r.analysis.severity.critical,
      high: r.analysis.severity.high,
      blocked: r.dependencies.blocked.length,
    });
    verifiers.push({ ordinal: n + 1, verify: result.verify });
  }
  for (const v of verifiers) await v.verify();
  await i.verify();
  const reviewed = rows.filter((r) => r.status === "REVIEWED");
  return {
    kind: "project-portfolio-review" as const,
    indexSha256: i.digest,
    projects: rows,
    counts: {
      total: rows.length,
      reviewed: reviewed.length,
      unavailable: rows.length - reviewed.length,
      files,
      bytes,
      statements,
      unknown: reviewed.reduce((n, r) => n + r.unknown, 0),
      critical: reviewed.reduce((n, r) => n + r.critical, 0),
      high: reviewed.reduce((n, r) => n + r.high, 0),
      blocked: reviewed.reduce((n, r) => n + r.blocked, 0),
    },
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
