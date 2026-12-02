import { createHash } from "node:crypto";
import { readLocalJson } from "./local-file.js";
import { parseRecoveryCase } from "../../core/src/recovery-contract.js";
import { evaluateSyntheticRecovery } from "../../core/src/recovery-engine.js";
import { generateSyntheticFixture } from "../../core/src/synthetic-fixture.js";
const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export async function recoverySummary(
  root: string,
  file: string,
  expected?: string,
) {
  if (expected !== undefined && !/^[a-f0-9]{64}$/.test(expected))
    throw new Error("INVALID_HASH");
  const raw = await readLocalJson(root, file, 65536),
    inputSha256 = digest(raw.bytes);
  if (expected !== undefined && inputSha256 !== expected)
    throw new Error("RECOVERY_DIGEST_MISMATCH");
  const scenario = parseRecoveryCase(raw.value);
  return {
    ...evaluateSyntheticRecovery(scenario),
    inputSha256,
    contractSha256: digest(JSON.stringify(scenario)),
    fixtureSha256: digest(
      JSON.stringify(generateSyntheticFixture(scenario.fixture)),
    ),
    digestMatched: expected !== undefined,
  };
}
