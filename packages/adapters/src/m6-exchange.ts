import { rootGuard } from "./runtime-journal-store.js";
import { readFile } from "node:fs/promises";
import { analyzeEngineFramework } from "./engine-framework.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import {
  exchangeLimitations,
  parseScopedExchange,
  parseScopedExchangePayload,
} from "../../core/src/m6-exchange.js";
import { evidenceConsumer } from "../../core/src/ecosystem-evidence.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";

export async function exportScopedExchange(
  root: string,
  file: string,
  consumer: string,
) {
  const target = evidenceConsumer(consumer);
  const manifest = JSON.parse(
    await readFile(
      new URL("../../../../package.json", import.meta.url),
      "utf8",
    ),
  ) as { version: unknown };
  const report = await analyzeEngineFramework(root, file);
  const findings = report.files.flatMap((entry) => entry.findings);
  const payload = parseScopedExchangePayload({
    producerVersion: manifest.version,
    engine: report.profile.family,
    engineVersion: report.profile.version,
    createdAt: new Date().toISOString(),
    limitations: exchangeLimitations,
    evidence: {
      schemaVersion: 1,
      kind: "persistivo-evidence-exchange",
      producer: "persistivo",
      consumer: target,
      framework: report.framework,
      reportSha256: hash(JSON.stringify(report)),
      manifestSha256: report.inputSha256,
      metrics: {
        files: report.files.length,
        statements: report.statements,
        critical: findings.filter((f) => f.severity === "critical").length,
        high: findings.filter((f) => f.severity === "high").length,
        unknownFiles: report.dependencyAssessment.unknownOrdinals.length,
        dependencies: report.dependencies.edges.length,
        blocked: report.dependencies.blocked.length,
        cycles: report.dependencies.cycles.length,
        missing: report.dependencies.missing.length,
      },
      verdict: "INCONCLUSIVE",
      executionStatus: "NOT_RUN",
      executable: false,
    },
  });
  return parseScopedExchange({
    schemaVersion: 2,
    kind: "persistivo-scoped-exchange",
    payload,
    payloadSha256: hash(JSON.stringify(payload)),
  });
}

export async function importScopedExchange(
  root: string,
  file: string,
  expected?: string,
) {
  const guard = await rootGuard(root);
  const raw = await readLocalJson(guard.selected, file, 65536);
  const inputSha256 = hash(raw.bytes);
  if (expected !== undefined && sha256(expected) !== inputSha256)
    throw Error("EXCHANGE_DIGEST_MISMATCH");
  const envelope = parseScopedExchange(raw.value);
  if (hash(JSON.stringify(envelope.payload)) !== envelope.payloadSha256)
    throw Error("EXCHANGE_PAYLOAD_CHANGED");
  await guard.verify();
  if (
    !(await readLocalJson(guard.selected, file, 65536)).bytes.equals(raw.bytes)
  )
    throw Error("EXCHANGE_INPUT_CHANGED");
  await guard.verify();
  return {
    envelope,
    inputSha256,
    digestMatched: expected !== undefined,
    provenance: "external-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}

/** Native Vinculivo v1 file contract. A digest is not a Git revision or an attestation. */
export async function exportVinculivoEvidence(root: string, file: string) {
  const envelope = await exportScopedExchange(root, file, "vinculivo");
  const p = envelope.payload;
  const e = p.evidence;
  return {
    schema: "vinculivo-evidence-v1" as const,
    provider: "Persistivo",
    title: "Static migration review (INCONCLUSIVE)",
    summary: [
      `Persistivo ${p.producerVersion}; ${p.engine} ${p.engineVersion}; ${e.framework}.`,
      `Files: ${e.metrics.files}; statements: ${e.metrics.statements}; critical: ${e.metrics.critical}; high: ${e.metrics.high}; unknown files: ${e.metrics.unknownFiles}.`,
      `Declared dependencies: ${e.metrics.dependencies}; blocked files: ${e.metrics.blocked}.`,
      `Manifest SHA-256: ${e.manifestSha256}.`,
      `Report SHA-256: ${e.reportSha256}.`,
      "Static-only, external-unverified evidence. No execution or release authority.",
    ].join(" "),
  };
}
