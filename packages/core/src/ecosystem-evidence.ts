import { exactRecord, boundedInteger, sha256 } from "./rehearsal-contract.js";
import { frameworks, type Framework } from "./framework-manifest.js";
export const consumers = [
  "probato-pr",
  "contractivo",
  "noditrivo",
  "orquestivo",
  "vinculivo",
  "vivativo",
] as const;
export type EvidenceConsumer = (typeof consumers)[number];
export function evidenceConsumer(value: unknown): EvidenceConsumer {
  if (
    typeof value !== "string" ||
    !consumers.includes(value as EvidenceConsumer)
  )
    throw Error("INVALID_EVIDENCE_CONSUMER");
  return value as EvidenceConsumer;
}
const metrics = [
  "files",
  "statements",
  "critical",
  "high",
  "unknownFiles",
  "dependencies",
  "blocked",
  "cycles",
  "missing",
] as const;
type Metrics = Record<(typeof metrics)[number], number>;
export function parseEcosystemEvidence(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "producer",
    "consumer",
    "framework",
    "reportSha256",
    "manifestSha256",
    "metrics",
    "verdict",
    "executionStatus",
    "executable",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "persistivo-evidence-exchange" ||
    r.producer !== "persistivo" ||
    r.verdict !== "INCONCLUSIVE" ||
    r.executionStatus !== "NOT_RUN" ||
    r.executable !== false ||
    typeof r.framework !== "string" ||
    !frameworks.includes(r.framework as Framework)
  )
    throw Error("INVALID_EXCHANGE");
  const raw = exactRecord(r.metrics, metrics),
    m = {} as Metrics;
  for (const k of metrics)
    m[k] = boundedInteger(
      raw[k],
      0,
      k === "statements" || k === "dependencies"
        ? 10000
        : k === "critical" || k === "high"
          ? 20000
          : 100,
    );
  if (
    m.files < 1 ||
    m.unknownFiles > m.files ||
    m.blocked > m.files ||
    m.cycles > m.blocked ||
    m.missing > m.blocked ||
    m.critical + m.high > 20000 ||
    m.dependencies > m.files * m.files
  )
    throw Error("INVALID_EXCHANGE_METRICS");
  return {
    schemaVersion: 1 as const,
    kind: "persistivo-evidence-exchange" as const,
    producer: "persistivo" as const,
    consumer: evidenceConsumer(r.consumer),
    framework: r.framework as Framework,
    reportSha256: sha256(r.reportSha256),
    manifestSha256: sha256(r.manifestSha256),
    metrics: m,
    verdict: "INCONCLUSIVE" as const,
    executionStatus: "NOT_RUN" as const,
    executable: false as const,
  };
}
export type EcosystemEvidence = ReturnType<typeof parseEcosystemEvidence>;
export function compareExchange(a: EcosystemEvidence, b: EcosystemEvidence) {
  const comparable =
    a.consumer === b.consumer &&
    a.framework === b.framework &&
    a.manifestSha256 === b.manifestSha256;
  // Only same exact manifest may be compared; no inferred causal attribution.
  return {
    kind: "ecosystem-evidence-comparison" as const,
    comparable,
    counts: comparable
      ? Object.fromEntries(metrics.map((k) => [k, b.metrics[k] - a.metrics[k]]))
      : null,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
    provenance: "external-unverified" as const,
  };
}
export function exchangeMarkdown(e: EcosystemEvidence) {
  return [
    "# Persistivo evidence exchange",
    "",
    "Consumer: " + e.consumer,
    "Framework: " + e.framework,
    "INCONCLUSIVE — no execution or release authority.",
    "",
    "| Metric | Value |",
    "| --- | ---: |",
    ...metrics.map((k) => "| " + k + " | " + e.metrics[k] + " |"),
    "",
    "Report SHA-256: " + e.reportSha256,
    "",
  ].join("\n");
}
