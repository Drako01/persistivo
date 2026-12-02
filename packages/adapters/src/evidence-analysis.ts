import { createHash } from "node:crypto";
import { readLocalJson } from "./local-file.js";
import { importOfflineEvidence } from "../../core/src/evidence-import.js";
import { compareOfflineEvidence } from "../../core/src/evidence-baseline.js";
const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export async function loadOfflineEvidence(
  root: string,
  file: string,
  expectedSha256?: string,
) {
  if (expectedSha256 !== undefined && !/^[a-f0-9]{64}$/.test(expectedSha256))
    throw new Error("INVALID_HASH");
  const raw = await readLocalJson(root, file, 5 * 1024 * 1024);
  const inputSha256 = digest(raw.bytes);
  if (expectedSha256 !== undefined && inputSha256 !== expectedSha256)
    throw new Error("EVIDENCE_DIGEST_MISMATCH");
  const evidence = importOfflineEvidence(raw.value);
  return {
    evidence,
    inputSha256,
    normalizedSha256: digest(JSON.stringify(evidence)),
    digestMatched: expectedSha256 !== undefined,
  };
}
export async function evidenceSummary(
  root: string,
  file: string,
  expectedSha256?: string,
) {
  const r = await loadOfflineEvidence(root, file, expectedSha256);
  return {
    kind: "offline-evidence-import" as const,
    provenance: "external-unverified" as const,
    inputSha256: r.inputSha256,
    normalizedSha256: r.normalizedSha256,
    digestMatched: r.digestMatched,
    version: r.evidence.engine.version,
    summary: r.evidence.summary,
    verdict: r.evidence.verdict,
    executable: false as const,
  };
}
export async function baselineSummary(
  root: string,
  before: string,
  after: string,
) {
  const a = await loadOfflineEvidence(root, before),
    b = await loadOfflineEvidence(root, after);
  const comparison = compareOfflineEvidence(a.evidence, b.evidence);
  return {
    ...comparison,
    beforeSha256: a.inputSha256,
    afterSha256: b.inputSha256,
  };
}
