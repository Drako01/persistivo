import { createHash } from "node:crypto";
import { importCatalogCapture } from "../../core/src/catalog-capture.js";
import { catalogDependencies } from "../../core/src/dependencies.js";
import { readLocalJson } from "./local-file.js";
const sha = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");
export async function captureSummary(
  root: string,
  file: string,
  expected?: string,
) {
  if (expected !== undefined && !/^[a-f0-9]{64}$/.test(expected))
    throw new Error("INVALID_HASH");
  const raw = await readLocalJson(root, file, 5 * 1024 * 1024);
  const inputSha256 = sha(raw.bytes);
  if (expected !== undefined && expected !== inputSha256)
    throw new Error("CAPTURE_DIGEST_MISMATCH");
  const capture = importCatalogCapture(raw.value),
    snapshot = capture.snapshot,
    graph = catalogDependencies(snapshot);
  return {
    kind: "postgresql-catalog-capture" as const,
    provenance: capture.provenance,
    verdict: capture.verdict,
    executable: false as const,
    inputSha256,
    normalizedSha256: sha(
      JSON.stringify({
        snapshot,
        omitted: capture.omitted,
        serverVersionNum: capture.serverVersionNum,
      }),
    ),
    digestMatched: expected !== undefined,
    version: snapshot.engine.version,
    objects: capture.objects,
    tables: snapshot.tables.length,
    columns: snapshot.tables.reduce((n, t) => n + t.columns.length, 0),
    constraints: snapshot.tables.reduce((n, t) => n + t.constraints.length, 0),
    indexes: snapshot.tables.reduce((n, t) => n + t.indexes.length, 0),
    dependencies: graph.edges.length,
    unresolved: graph.unresolved,
    cycleOrBlocked: graph.cycleOrBlocked.length,
    omitted: capture.omitted,
    limitations: [
      ...snapshot.omissions,
      "EXTERNAL_CAPTURE_UNVERIFIED",
      "NO_SOURCE_PERMISSION_ATTESTATION",
      "NO_RUNTIME_OBSERVATIONS",
    ],
  };
}
