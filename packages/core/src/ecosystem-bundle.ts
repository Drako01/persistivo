import { exactRecord, sha256 } from "./rehearsal-contract.js";
import {
  consumers,
  parseEcosystemEvidence,
  type EcosystemEvidence,
} from "./ecosystem-evidence.js";
// Bundle shares one reviewed analysis across explicitly selected consumers.
// It does not grant release, execution or interoperability authority.
export function parseExchangeBundle(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "manifestSha256",
    "reportSha256",
    "envelopes",
    "verdict",
    "executable",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "persistivo-exchange-bundle" ||
    r.verdict !== "INCONCLUSIVE" ||
    r.executable !== false ||
    !Array.isArray(r.envelopes) ||
    r.envelopes.length < 1 ||
    r.envelopes.length > consumers.length
  )
    throw Error("INVALID_EXCHANGE_BUNDLE");
  const manifestSha256 = sha256(r.manifestSha256),
    reportSha256 = sha256(r.reportSha256),
    envelopes = r.envelopes.map(parseEcosystemEvidence);
  const first = envelopes[0]!;
  if (
    new Set(envelopes.map((e) => e.consumer)).size !== envelopes.length ||
    envelopes.some(
      (e) =>
        e.manifestSha256 !== manifestSha256 ||
        e.reportSha256 !== reportSha256 ||
        e.framework !== first.framework ||
        JSON.stringify(e.metrics) !== JSON.stringify(first.metrics),
    )
  )
    throw Error("INCONSISTENT_EXCHANGE_BUNDLE");
  return {
    schemaVersion: 1 as const,
    kind: "persistivo-exchange-bundle" as const,
    manifestSha256,
    reportSha256,
    envelopes,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
export function bundleFromEvidence(
  source: EcosystemEvidence,
  targets: readonly EcosystemEvidence["consumer"][],
) {
  return parseExchangeBundle({
    schemaVersion: 1,
    kind: "persistivo-exchange-bundle",
    manifestSha256: source.manifestSha256,
    reportSha256: source.reportSha256,
    envelopes: targets.map((consumer) => ({ ...source, consumer })),
    verdict: "INCONCLUSIVE",
    executable: false,
  });
}
