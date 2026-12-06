import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
import {
  noditrivoEvidenceMaterial,
  parseContractivoReport,
} from "../../core/src/m6-native-contracts.js";

export async function importNativeConsumerEvidence(
  root: string,
  file: string,
  consumer: unknown,
) {
  const guard = await rootGuard(root),
    raw = await readLocalJson(guard.selected, file, 262144),
    inputSha256 = hash(raw.bytes);
  let metrics: Record<string, number>, nativeDigest: string;
  if (consumer === "noditrivo") {
    if (!Array.isArray(raw.value) || raw.value.length > 1000)
      throw Error("NODITRIVO_LIMIT");
    const items = raw.value.map(noditrivoEvidenceMaterial);
    if (
      new Set(items.map((i) => i.id)).size !== items.length ||
      items.some((i) => hash(i.material).slice(0, 16) !== i.id)
    )
      throw Error("NODITRIVO_DIGEST");
    metrics = {
      findings: items.length,
      breaking: items.filter((i) => i.severity === "breaking").length,
      potential: items.filter((i) => i.severity === "potentially-breaking")
        .length,
    };
    nativeDigest = hash(
      JSON.stringify(
        items.map(({ id, rule, severity, confidence }) => ({
          id,
          rule,
          severity,
          confidence,
        })),
      ),
    );
  } else if (consumer === "contractivo") {
    const parsed = parseContractivoReport(raw.value);
    if (hash(JSON.stringify(parsed.body)) !== parsed.digest)
      throw Error("CONTRACTIVO_DIGEST");
    metrics = { ...parsed.body.counts };
    nativeDigest = parsed.digest;
  } else throw Error("NATIVE_CONSUMER_UNSUPPORTED");
  await guard.verify();
  if (
    hash((await readLocalJson(guard.selected, file, 262144)).bytes) !==
    inputSha256
  )
    throw Error("NATIVE_INPUT_CHANGED");
  await guard.verify();
  return {
    kind: "persistivo-native-consumer-review",
    consumer,
    inputSha256,
    nativeDigest,
    metrics,
    provenance: "external-unverified",
    verdict: "INCONCLUSIVE",
    executable: false,
  };
}
