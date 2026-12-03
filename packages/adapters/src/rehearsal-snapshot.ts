import { createHash } from "node:crypto";
import {
  parseRelationalCatalog,
  compareRelationalCatalogs,
  type CatalogSnapshot,
} from "../../core/src/relational-catalog.js";
import { publishRuntimeArtifact, rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import type {
  RelationalEvent,
  reviewRelationalJournal,
} from "./relational-journal.js";

type Journal = Awaited<ReturnType<typeof reviewRelationalJournal>>;
type Stage = "setup" | "up" | "down" | "forward";
type Point = "snapshot-before" | "snapshot-after";
type Capture = {
  schemaSha256: string;
  dataSha256: string;
  tables: number;
  rows: number;
  catalog: CatalogSnapshot;
};
type Binding = {
  runId: string;
  planSha256: string;
  targetSha256: string;
};
const hash = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const name = (runId: string, stage: Stage, point: Point) =>
  "relational-snapshot-" + runId + "-" + stage + "-" + point + ".json";
const stages = ["setup", "up", "down", "forward"] as const;
const points = ["snapshot-before", "snapshot-after"] as const;
const sha = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const object = (v: unknown) => {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("REHEARSAL_SNAPSHOT_SHAPE");
  return v as Record<string, unknown>;
};
const exact = (r: Record<string, unknown>, keys: string[]) => {
  if (
    Object.keys(r).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(r, k))
  )
    throw Error("REHEARSAL_SNAPSHOT_SHAPE");
};
function parseCapture(input: unknown): Capture | null {
  if (input === null) return null;
  const r = object(input);
  exact(r, ["schemaSha256", "dataSha256", "tables", "rows", "catalog"]);
  const catalog = parseRelationalCatalog(r.catalog);
  if (
    !sha(r.schemaSha256) ||
    !sha(r.dataSha256) ||
    !Number.isSafeInteger(r.tables) ||
    r.tables !== catalog.objects.length ||
    typeof r.rows !== "number" ||
    !Number.isSafeInteger(r.rows) ||
    r.rows < 0 ||
    r.rows > 1024
  )
    throw Error("REHEARSAL_SNAPSHOT_SHAPE");
  return {
    schemaSha256: r.schemaSha256 as string,
    dataSha256: r.dataSha256 as string,
    tables: r.tables as number,
    rows: r.rows,
    catalog,
  };
}
export async function recordRehearsalSnapshot(
  root: string,
  binding: Binding,
  stage: Stage,
  point: Point,
  capture: Capture | null,
  append: (event: RelationalEvent) => Promise<void>,
) {
  if (
    !/^[a-f0-9]{32}$/.test(binding.runId) ||
    !sha(binding.planSha256) ||
    !sha(binding.targetSha256) ||
    !stages.includes(stage) ||
    !points.includes(point)
  )
    throw Error("REHEARSAL_SNAPSHOT_BINDING");
  const value = parseCapture(capture);
  if (
    value &&
    value.catalog.sourceSha256 !== hash(JSON.stringify(binding.targetSha256))
  )
    throw Error("REHEARSAL_SNAPSHOT_SCOPE");
  const artifact = {
    schemaVersion: 1,
    kind: "owned-rehearsal-snapshot",
    adapterVersion: "relational-snapshot-v1",
    ...binding,
    stage,
    point,
    completeness: value ? "SUPPORTED_SUBSET" : "INCOMPLETE",
    capture: value,
  };
  const bytes = JSON.stringify(artifact) + "\n";
  if (Buffer.byteLength(bytes) > 1048576)
    throw Error("REHEARSAL_SNAPSHOT_BUDGET");
  const guard = await rootGuard(root);
  await publishRuntimeArtifact(
    guard.selected,
    name(binding.runId, stage, point),
    bytes,
  );
  await guard.verify();
  await append({
    stage,
    phase: point,
    targetSha256: binding.targetSha256,
    statementSha256: hash(bytes),
    result: value ? "OK" : "UNKNOWN",
  });
}
export async function reviewRehearsalSnapshots(root: string, journal: Journal) {
  const results = [];
  const guard = await rootGuard(root);
  for (const stage of stages) {
    const captures: Partial<Record<Point, Capture | null>> = {};
    for (const point of points) {
      const ref = journal.snapshotRefs[stage + ":" + point];
      if (!ref) continue;
      if (!journal.runId) throw Error("REHEARSAL_SNAPSHOT_BINDING");
      const raw = await readLocalJson(
        guard.selected,
        name(journal.runId, stage, point),
        1048576,
      );
      const r = object(raw.value);
      exact(r, [
        "schemaVersion",
        "kind",
        "adapterVersion",
        "runId",
        "planSha256",
        "targetSha256",
        "stage",
        "point",
        "completeness",
        "capture",
      ]);
      const capture = parseCapture(r.capture);
      if (
        hash(raw.bytes) !== ref.sha256 ||
        r.schemaVersion !== 1 ||
        r.kind !== "owned-rehearsal-snapshot" ||
        r.adapterVersion !== "relational-snapshot-v1" ||
        r.runId !== journal.runId ||
        r.planSha256 !== journal.planSha256 ||
        r.targetSha256 !== journal.targetSha256 ||
        r.stage !== stage ||
        r.point !== point ||
        r.completeness !== (capture ? "SUPPORTED_SUBSET" : "INCOMPLETE") ||
        ref.result !== (capture ? "OK" : "UNKNOWN") ||
        (capture &&
          (capture.catalog.family !== journal.engine ||
            capture.catalog.sourceSha256 !==
              hash(JSON.stringify(journal.targetSha256))))
      )
        throw Error("REHEARSAL_SNAPSHOT_UNBOUND");
      captures[point] = capture;
    }
    if (!Object.keys(captures).length) continue;
    const before = captures["snapshot-before"] ?? null;
    const after = captures["snapshot-after"] ?? null;
    const drift =
      before && after
        ? compareRelationalCatalogs(before.catalog, after.catalog)
        : null;
    results.push({
      stage,
      before,
      after,
      drift,
      completeness:
        before && after && drift?.comparable
          ? "SUPPORTED_SUBSET"
          : "INCOMPLETE",
    });
  }
  await guard.verify();
  if (
    journal.terminalResult === "OK" &&
    journal.schemaVersion === 2 &&
    (results.length < 2 ||
      results.some((r) => r.completeness !== "SUPPORTED_SUBSET"))
  )
    throw Error("REHEARSAL_SNAPSHOT_INCOMPLETE");
  return results;
}

/** Compare the execution observations independently of catalog presentation. */
export function snapshotDigest(value: {
  schemaSha256: string;
  dataSha256: string;
  tables: number;
  rows: number;
}) {
  return hash(
    JSON.stringify({
      schemaSha256: value.schemaSha256,
      dataSha256: value.dataSha256,
      tables: value.tables,
      rows: value.rows,
    }),
  );
}
