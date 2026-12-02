import { createHash } from "node:crypto";
import { readLocalJson } from "./local-file.js";
import { parseIntegrityCase } from "../../core/src/integrity-contract.js";
import { evaluateSyntheticIntegrity } from "../../core/src/integrity-evaluator.js";
import { generateSyntheticFixture } from "../../core/src/synthetic-fixture.js";
const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export async function integritySummary(
  root: string,
  file: string,
  expected?: string,
) {
  if (expected !== undefined && !/^[a-f0-9]{64}$/.test(expected))
    throw new Error("INVALID_HASH");
  const raw = await readLocalJson(root, file, 65536),
    inputSha256 = digest(raw.bytes);
  if (expected !== undefined && inputSha256 !== expected)
    throw new Error("INTEGRITY_DIGEST_MISMATCH");
  const scenario = parseIntegrityCase(raw.value);
  const fixtureSha256 = digest(
    JSON.stringify(generateSyntheticFixture(scenario.fixture)),
  );
  const report = evaluateSyntheticIntegrity(scenario);
  return {
    ...report,
    inputSha256,
    contractSha256: digest(JSON.stringify(scenario)),
    fixtureSha256,
    digestMatched: expected !== undefined,
  };
}
