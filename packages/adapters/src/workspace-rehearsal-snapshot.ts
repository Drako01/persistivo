import { postgresSourceProgram } from "./postgres-source-program.js";
import { importCatalogCapture } from "../../core/src/catalog-capture.js";
import { compareSchemas } from "../../core/src/schema-diff.js";
import {
  exactRecord,
  sha256,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { workspaceSchema } from "../../core/src/workspace-sql.js";
import { hash } from "./runtime-preflight.js";
import { publishRuntimeArtifact, rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";

type Binding = {
  runId: string;
  planSha256: string;
  targetSha256: string;
};
type Point = "before" | "after";
type Query = (sql: string) => Promise<string>;
type Data = { tableSha256: string; rows: number; dataSha256: string };
const maxBytes = 1048576;
const maxRows = 1024;
const digest = (v: unknown) => hash(JSON.stringify(v));

// The fixed catalog CTE is shared with M2; only the owned scope is substituted.
// The source connection/ACL program is never used to authorize this operation.
const begin = postgresSourceProgram.indexOf("WITH\nrequested AS");
const end = postgresSourceProgram.indexOf("\n\\else", begin);
if (begin < 0 || end <= begin) throw Error("WORKSPACE_CATALOG_PROGRAM");
export const workspaceCatalogQuery =
  "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; " +
  postgresSourceProgram
    .slice(begin, end)
    .replaceAll(":'scope'", "'" + workspaceSchema + "'") +
  " ROLLBACK;";
const leaf = (name: string) => {
  if (!/^[a-z][a-z0-9_]{0,39}$/.test(name))
    throw Error("WORKSPACE_CATALOG_SCOPE");
  return '"' + name + '"';
};
const artifactName = (id: string, point: Point) =>
  "workspace-snapshot-" + runtimeRunId(id) + "-" + point + ".json";

function parseCapture(input: unknown, binding: Binding) {
  const r = exactRecord(input, ["catalog", "data"]);
  const imported = importCatalogCapture(r.catalog);
  const snapshot = imported.snapshot;
  if (
    snapshot.sourceSha256 !== binding.targetSha256 ||
    snapshot.scope.length !== 1 ||
    snapshot.scope[0] !== workspaceSchema ||
    !/^16\./.test(snapshot.engine.version) ||
    !Array.isArray(r.data) ||
    r.data.length !== snapshot.tables.length
  )
    throw Error("WORKSPACE_CATALOG_SCOPE");
  const data = r.data.map((v) => {
    const d = exactRecord(v, ["tableSha256", "rows", "dataSha256"]);
    return {
      tableSha256: sha256(d.tableSha256),
      rows: boundedInteger(d.rows, 0, maxRows),
      dataSha256: sha256(d.dataSha256),
    };
  });
  if (
    data.reduce((n, d) => n + d.rows, 0) > maxRows ||
    data.some((d, i) => d.tableSha256 !== hash(snapshot.tables[i]!.name))
  )
    throw Error("WORKSPACE_DATA_BINDING");
  return {
    snapshot,
    data,
    schemaSha256: digest(snapshot),
    dataSha256: digest(data),
    complete: Object.values(imported.omitted).every((v) => v === 0),
  };
}
export async function captureWorkspaceRehearsal(
  binding: Binding,
  query: Query,
) {
  const raw = await query(workspaceCatalogQuery);
  let bytes = Buffer.byteLength(raw),
    rows = 0;
  if (bytes > maxBytes) throw Error("WORKSPACE_SNAPSHOT_BUDGET");
  const original = parseStrictJson(raw) as Record<string, unknown>;
  const imported = importCatalogCapture(original);
  if (imported.snapshot.scope[0] !== workspaceSchema)
    throw Error("WORKSPACE_CATALOG_SCOPE");
  const catalog = {
    ...original,
    schemaVersion: 2,
    sourceSha256: binding.targetSha256,
  };
  const data: Data[] = [];
  for (const table of imported.snapshot.tables) {
    const payload = await query(
      "SELECT COALESCE(jsonb_agg(payload ORDER BY payload::text COLLATE \"C\"),'[]'::jsonb) FROM " +
        '(SELECT to_jsonb(t) AS payload FROM "' +
        workspaceSchema +
        '".' +
        leaf(table.name) +
        " t LIMIT 1025) s;",
    );
    bytes += Buffer.byteLength(payload);
    if (bytes > maxBytes) throw Error("WORKSPACE_SNAPSHOT_BUDGET");
    const values = parseStrictJson(payload);
    if (!Array.isArray(values)) throw Error("WORKSPACE_DATA_INVALID");
    rows += values.length;
    if (rows > maxRows) throw Error("WORKSPACE_SNAPSHOT_BUDGET");
    data.push({
      tableSha256: hash(table.name),
      rows: values.length,
      dataSha256: hash(payload),
    });
  }
  const finalCatalog = await query(workspaceCatalogQuery);
  if (
    Buffer.byteLength(finalCatalog) > maxBytes ||
    digest(parseStrictJson(finalCatalog)) !== digest(original)
  )
    throw Error("WORKSPACE_CATALOG_CHANGED");
  const capture = { catalog, data };
  parseCapture(capture, binding);
  return capture;
}
export function comparableWorkspaceSnapshot(
  capture: unknown,
  binding: Binding,
) {
  const value = parseCapture(capture, binding);
  if (!value.complete) throw Error("M4_PG_COMPENSATION_SNAPSHOT_INCOMPLETE");
  const { sourceSha256: _source, ...schema } = value.snapshot;
  return digest({ schema, data: value.data });
}
export async function persistWorkspaceRehearsalSnapshot(
  root: string,
  binding: Binding,
  point: Point,
  query: Query,
  journalChainSha256?: string | null,
) {
  runtimeRunId(binding.runId);
  sha256(binding.planSha256);
  sha256(binding.targetSha256);
  if (point !== "before" && point !== "after")
    throw Error("WORKSPACE_SNAPSHOT_POINT");
  let capture: Awaited<ReturnType<typeof captureWorkspaceRehearsal>> | null =
    null;
  let summary: ReturnType<typeof parseCapture> | null = null;
  try {
    if (journalChainSha256 === null)
      throw Error("WORKSPACE_SNAPSHOT_JOURNAL_UNAVAILABLE");
    capture = await captureWorkspaceRehearsal(binding, query);
    summary = parseCapture(capture, binding);
  } catch {
    capture = null;
  }
  if (journalChainSha256 !== undefined && point !== "after")
    throw Error("WORKSPACE_SNAPSHOT_CHAIN");
  const chain =
    journalChainSha256 === undefined
      ? {}
      : {
          journalChainSha256:
            journalChainSha256 === null ? null : sha256(journalChainSha256),
          baselineArtifactSha256: hash(
            (
              await readLocalJson(
                root,
                artifactName(binding.runId, "before"),
                maxBytes,
              )
            ).bytes,
          ),
        };
  const artifact = {
    schemaVersion: 1,
    adapterVersion: "postgresql-workspace-snapshot-v1",
    kind: "workspace-owned-snapshot",
    ...binding,
    point,
    capture,
    ...chain,
  };
  const bytes = JSON.stringify(artifact) + "\n";
  const artifactSha256 = await publishRuntimeArtifact(
    root,
    artifactName(binding.runId, point),
    bytes,
  );
  return {
    artifactSha256,
    schemaSha256: summary?.schemaSha256 ?? null,
    dataSha256: summary?.dataSha256 ?? null,
    complete: summary?.complete === true,
  };
}
export async function reviewWorkspaceRehearsalSnapshots(
  root: string,
  binding: Binding,
  journalChainSha256?: string | null,
) {
  const guard = await rootGuard(root);
  const read = async (point: Point, baselineArtifactSha256?: string) => {
    const raw = await readLocalJson(
      guard.selected,
      artifactName(binding.runId, point),
      maxBytes,
    );
    const bound = point === "after" && journalChainSha256 !== undefined;
    const r = exactRecord(raw.value, [
      "schemaVersion",
      "adapterVersion",
      "kind",
      "runId",
      "planSha256",
      "targetSha256",
      "point",
      "capture",
      ...(bound ? ["journalChainSha256", "baselineArtifactSha256"] : []),
    ]);
    if (
      bound &&
      (r.journalChainSha256 !==
        (journalChainSha256 === null ? null : sha256(journalChainSha256)) ||
        r.baselineArtifactSha256 !== baselineArtifactSha256)
    )
      throw Error("WORKSPACE_SNAPSHOT_CHAIN");
    if (
      r.schemaVersion !== 1 ||
      r.adapterVersion !== "postgresql-workspace-snapshot-v1" ||
      r.kind !== "workspace-owned-snapshot" ||
      r.runId !== binding.runId ||
      r.planSha256 !== binding.planSha256 ||
      r.targetSha256 !== binding.targetSha256 ||
      r.point !== point
    )
      throw Error("WORKSPACE_SNAPSHOT_BINDING");
    if (bound && journalChainSha256 === null && r.capture !== null)
      throw Error("WORKSPACE_SNAPSHOT_CHAIN");
    const summary =
      r.capture === null
        ? {
            snapshot: null,
            data: [],
            schemaSha256: null,
            dataSha256: null,
            complete: false,
          }
        : parseCapture(r.capture, binding);
    return {
      ...summary,
      artifactSha256: hash(raw.bytes),
      comparableSha256: summary.complete
        ? comparableWorkspaceSnapshot(r.capture, binding)
        : null,
    };
  };
  const before = await read("before");
  const after = await read("after", before.artifactSha256);
  await guard.verify();
  const drift =
    before.snapshot && after.snapshot && before.complete && after.complete
      ? compareSchemas(before.snapshot, after.snapshot)
      : {
          comparable: false,
          differences: [],
          verdict: "INCONCLUSIVE" as const,
          limitations: ["SNAPSHOT_INCOMPLETE"],
        };
  return {
    before,
    after,
    drift,
    completeness:
      before.complete && after.complete && drift.comparable
        ? "SUPPORTED_SUBSET"
        : "INCOMPLETE",
    effect: !drift.comparable
      ? "UNKNOWN"
      : before.schemaSha256 === after.schemaSha256 &&
          before.dataSha256 === after.dataSha256
        ? "UNCHANGED"
        : "CHANGED",
    provenance: "local-unverified",
    release: "INCONCLUSIVE",
    resumeAuthorized: false,
  };
}
