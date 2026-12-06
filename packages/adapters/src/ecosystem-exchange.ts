import { analyzeFramework } from "./framework-analysis.js";
import {
  parseEcosystemEvidence,
  evidenceConsumer,
  compareExchange,
} from "../../core/src/ecosystem-evidence.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
export async function buildExchange(
  root: string,
  file: string,
  consumer: string,
) {
  const target = evidenceConsumer(consumer),
    r = await analyzeFramework(root, file);
  const evidence = parseEcosystemEvidence({
    schemaVersion: 1,
    kind: "persistivo-evidence-exchange",
    producer: "persistivo",
    consumer: target,
    framework: r.framework,
    reportSha256: r.reportSha256,
    manifestSha256: r.inputSha256,
    metrics: {
      files: r.files.length,
      statements: r.analysis.statements,
      critical: r.analysis.severity.critical,
      high: r.analysis.severity.high,
      unknownFiles: r.analysis.unknownFiles,
      dependencies: r.dependencies.edges.length,
      blocked: r.dependencies.blocked.length,
      cycles: r.dependencies.cycles.length,
      missing: r.dependencies.missing.length,
    },
    verdict: "INCONCLUSIVE",
    executionStatus: "NOT_RUN",
    executable: false,
  });
  return { evidence, evidenceSha256: hash(JSON.stringify(evidence)) };
}
export async function importExchange(
  root: string,
  file: string,
  expected?: string,
) {
  const raw = await readLocalJson(root, file, 65536),
    inputSha256 = hash(raw.bytes);
  if (expected !== undefined && expected !== inputSha256)
    throw Error("EXCHANGE_DIGEST_MISMATCH");
  const evidence = parseEcosystemEvidence(raw.value);
  return {
    evidence,
    inputSha256,
    normalizedSha256: hash(JSON.stringify(evidence)),
    digestMatched: expected !== undefined,
    provenance: "external-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
export async function exchangeSummary(root: string, file: string) {
  const raw = await readLocalJson(root, file, 65536);
  const inputSha256 = hash(raw.bytes);
  if (
    raw.value &&
    typeof raw.value === "object" &&
    "schemaVersion" in raw.value &&
    raw.value.schemaVersion === 2
  ) {
    const { importScopedExchange } = await import("./m6-exchange.js");
    const r = await importScopedExchange(root, file, inputSha256);
    return {
      inputSha256,
      normalizedSha256: r.envelope.payloadSha256,
      metrics: r.envelope.payload.evidence.metrics,
      verdict: r.verdict,
      executable: false as const,
    };
  }
  const r = await importExchange(root, file, inputSha256);
  return {
    inputSha256: r.inputSha256,
    normalizedSha256: r.normalizedSha256,
    metrics: r.evidence.metrics,
    verdict: r.verdict,
    executable: false as const,
  };
}
export async function compareExchanges(
  root: string,
  before: string,
  after: string,
) {
  const a = await importExchange(root, before),
    b = await importExchange(root, after);
  return {
    ...compareExchange(a.evidence, b.evidence),
    beforeSha256: a.inputSha256,
    afterSha256: b.inputSha256,
  };
}
