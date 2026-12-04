import { resolveEngine } from "./engine-registry.js";
import { parseEcosystemEvidence } from "./ecosystem-evidence.js";
import { exactRecord, sha256 } from "./rehearsal-contract.js";

export const exchangeLimitations = [
  "STATIC_ONLY",
  "DECLARED_DEPENDENCY_COUNTS_ONLY",
  "NO_CONSUMER_ACCEPTANCE",
  "NO_EXECUTION_AUTHORITY",
] as const;

export function parseScopedExchangePayload(value: unknown) {
  const r = exactRecord(value, [
    "producerVersion",
    "engine",
    "engineVersion",
    "createdAt",
    "limitations",
    "evidence",
  ]);
  const limitations = r.limitations;
  if (
    typeof r.producerVersion !== "string" ||
    !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(r.producerVersion) ||
    typeof r.engineVersion !== "string" ||
    typeof r.createdAt !== "string" ||
    !/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.createdAt) ||
    !Array.isArray(limitations) ||
    limitations.length !== exchangeLimitations.length ||
    exchangeLimitations.some((item, i) => limitations[i] !== item)
  )
    throw Error("INVALID_SCOPED_EXCHANGE");
  const createdAt = new Date(r.createdAt);
  if (
    !Number.isFinite(createdAt.getTime()) ||
    createdAt.toISOString() !== r.createdAt
  )
    throw Error("INVALID_EXCHANGE_CLOCK");
  const profile = resolveEngine(r.engine).describe(r.engineVersion);
  return {
    producerVersion: r.producerVersion,
    engine: profile.family,
    engineVersion: profile.version,
    createdAt: r.createdAt,
    limitations: [...exchangeLimitations],
    evidence: parseEcosystemEvidence(r.evidence),
  };
}

export function parseScopedExchange(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "payload",
    "payloadSha256",
  ]);
  if (r.schemaVersion !== 2 || r.kind !== "persistivo-scoped-exchange")
    throw Error("INVALID_SCOPED_EXCHANGE");
  return {
    schemaVersion: 2 as const,
    kind: "persistivo-scoped-exchange" as const,
    payload: parseScopedExchangePayload(r.payload),
    payloadSha256: sha256(r.payloadSha256),
  };
}
