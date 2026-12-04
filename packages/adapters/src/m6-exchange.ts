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
    await readFile(new URL("../../../../package.json", import.meta.url), "utf8"),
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
  const raw = await readLocalJson(root, file, 65536);
  const inputSha256 = hash(raw.bytes);
  if (expected !== undefined && sha256(expected) !== inputSha256)
    throw Error("EXCHANGE_DIGEST_MISMATCH");
  const envelope = parseScopedExchange(raw.value);
  if (hash(JSON.stringify(envelope.payload)) !== envelope.payloadSha256)
    throw Error("EXCHANGE_PAYLOAD_CHANGED");
  return {
    envelope,
    inputSha256,
    digestMatched: expected !== undefined,
    provenance: "external-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
