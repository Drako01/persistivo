import { createHash } from "node:crypto";
import {
  canonicalProjection,
  type ProjectionScope,
} from "../../core/src/integrity-projection.js";
import type { CompiledCheck } from "../../core/src/relational-plan.js";

export function projectionMetric(
  scope: ProjectionScope,
  rows: readonly (readonly unknown[])[],
): number | null {
  const result = canonicalProjection(scope, rows);
  if (result.result === "INCONCLUSIVE") return null;
  if (result.result === "FAIL") return 1;
  if (result.result !== "OBSERVED") return null;
  const digest = createHash("sha256").update(result.canonical).digest("hex");
  return digest === scope.expectedSha256 ? 0 : 1;
}

export function serverCheckMetric(
  check: CompiledCheck,
  raw: string,
  delimiter = "\t",
) {
  if (check.projection) {
    if (Buffer.byteLength(raw) > check.projection.maxBytes) return null;
    const body = raw.replace(/\r?\n$/, "");
    const rows =
      body === "" ? [] : body.split("\n").map((r) => r.split(delimiter));
    return projectionMetric(check.projection, rows);
  }
  const value = raw.trim();
  return /^-?\d+$/.test(value) && Number.isSafeInteger(Number(value))
    ? Number(value)
    : null;
}
