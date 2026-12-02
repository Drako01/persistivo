import { createHash } from "node:crypto";
import { readLocalJson } from "./local-file.js";
import { analyzeEngineDirectory } from "./engine-analysis.js";
import { parseLedger } from "../../core/src/ledger-input.js";
import { compareLedger } from "../../core/src/ledger.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
const hash = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
export async function reviewEngineLedger(
  root: string,
  family: string,
  version: string,
  directory: string,
  file: string,
) {
  const report = await analyzeEngineDirectory(root, family, version, directory);
  const raw = await readLocalJson(root, file, 1024 * 1024);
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
  const declared = parseLedger({ schemaVersion: 1, entries: r.entries });
  const comparison = compareLedger(
    report.migrations.map((m) => ({ name: m.name, sha256: m.sha256 })),
    declared,
  );
  return {
    family,
    version,
    ledgerSha256: hash(raw.bytes),
    localFiles: report.migrations.length,
    applied: declared.length,
    findings: comparison.findings.map((f) => ({
      code: f.code,
      migrationSha256: hash(f.name),
    })),
    writes: false as const,
    release: "INCONCLUSIVE" as const,
  };
}
