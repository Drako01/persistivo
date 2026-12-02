import {
  consumers,
  evidenceConsumer,
} from "../../core/src/ecosystem-evidence.js";
import {
  bundleFromEvidence,
  parseExchangeBundle,
} from "../../core/src/ecosystem-bundle.js";
import { buildExchange } from "./ecosystem-exchange.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
export async function exportExchangeBundle(
  root: string,
  file: string,
  selection: string,
) {
  if (selection.length > 128) throw Error("EXCHANGE_TARGET_LIMIT");
  const targets =
    selection === "all"
      ? [...consumers]
      : selection.split(",").map(evidenceConsumer);
  if (
    !targets.length ||
    targets.length > consumers.length ||
    new Set(targets).size !== targets.length
  )
    throw Error("INVALID_EXCHANGE_TARGETS");
  const source = await buildExchange(root, file, targets[0]!);
  const bundle = bundleFromEvidence(source.evidence, targets);
  return { bundle, bundleSha256: hash(JSON.stringify(bundle)) };
}
export async function importExchangeBundle(root: string, file: string) {
  const raw = await readLocalJson(root, file, 262144),
    bundle = parseExchangeBundle(raw.value);
  return {
    kind: "exchange-bundle-review" as const,
    inputSha256: hash(raw.bytes),
    normalizedSha256: hash(JSON.stringify(bundle)),
    consumers: bundle.envelopes.length,
    metrics: bundle.envelopes[0]!.metrics,
    provenance: "external-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
