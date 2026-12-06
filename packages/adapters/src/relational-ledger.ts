import { createHash } from "node:crypto";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { readEngineDirectoryReview } from "./engine-analysis.js";
import { parseLedger } from "../../core/src/ledger-input.js";
import { compareLedger } from "../../core/src/ledger.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import { localPath } from "./local-path.js";
const hash = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
export async function reviewEngineLedger(
  root: string,
  family: string,
  version: string,
  directory: string,
  file: string,
) {
  const guard = await rootGuard(localPath(root)),
    raw = await readLocalJson(guard.selected, file, 1024 * 1024);
  if (!raw.value || typeof raw.value !== "object" || Array.isArray(raw.value))
    throw Error("ENGINE_LEDGER_SHAPE");
  const r = raw.value as Record<string, unknown>;
  if (
    Object.keys(r).length !== 4 ||
    r.schemaVersion !== 1 ||
    r.family !== family ||
    r.version !== version
  )
    throw Error("ENGINE_LEDGER_BINDING");
  resolveEngine(r.family).describe(version);
  const declared = parseLedger({ schemaVersion: 1, entries: r.entries }),
    { report, verify } = await readEngineDirectoryReview(
      guard.selected,
      family,
      version,
      directory,
    );
  const comparison = compareLedger(
    report.migrations.map((m) => ({ name: m.name, sha256: m.sha256 })),
    declared,
  );
  if (
    hash((await readLocalJson(guard.selected, file, 1024 * 1024)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("ENGINE_LEDGER_CHANGED");
  await verify();
  await guard.verify();
  return {
    family,
    version,
    ledgerSha256: hash(raw.bytes),
    sourceSetSha256: hash(
      JSON.stringify(
        report.migrations.map((m) => [m.ordinal, m.relativePath, m.sha256]),
      ),
    ),
    localFiles: report.migrations.length,
    applied: declared.length,
    localGaps: comparison.localGaps,
    ledgerGaps: comparison.ledgerGaps,
    findings: comparison.findings.map((f) => ({
      code: f.code,
      migrationSha256: hash(f.name),
    })),
    writes: false as const,
    release: "INCONCLUSIVE" as const,
  };
}
