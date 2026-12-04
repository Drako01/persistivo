import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import {
  reviewM5RelationalRun,
  reviewM5RuntimeRun,
  reviewM5StaticProject,
  migrateM5OfflineReport,
  readM5Report,
} from "./m5-evidence-review.js";
import { reviewM5Workspace } from "./m5-workspace-evidence.js";
import { hash } from "./runtime-preflight.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import type { FindingTarget } from "./finding-targets.js";

const filename = (v: unknown) => {
  if (typeof v !== "string" || !/^[a-zA-Z0-9_-]{1,80}\.json$/.test(v))
    throw Error("M5_SELECTION_FILE");
  return v;
};
const directory = (v: unknown) => {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(v))
    throw Error("M5_SELECTION_DIRECTORY");
  return v;
};
export function parseM5Selection(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("M5_SELECTION_INVALID");
  const base = input as Record<string, unknown>;
  if (base.schemaVersion !== 1) throw Error("M5_SELECTION_VERSION");
  switch (base.kind) {
    case "relational": {
      const r = exactRecord(input, ["schemaVersion", "kind", "runId"]);
      return { kind: "relational" as const, runId: runtimeRunId(r.runId) };
    }
    case "runtime": {
      const r = exactRecord(input, ["schemaVersion", "kind", "runId", "draft"]);
      return {
        kind: "runtime" as const,
        runId: runtimeRunId(r.runId),
        draft: filename(r.draft),
      };
    }
    case "workspace": {
      const r = exactRecord(input, [
        "schemaVersion",
        "kind",
        "runId",
        "project",
        "draft",
        "mode",
        "selection",
      ]);
      if (
        r.mode !== "bound" &&
        r.mode !== "independent" &&
        r.mode !== "recovery"
      )
        throw Error("M5_SELECTION_MODE");
      if ((r.mode === "recovery") !== (r.selection !== null))
        throw Error("M5_SELECTION_RECOVERY");
      return {
        kind: "workspace" as const,
        runId: runtimeRunId(r.runId),
        project: filename(r.project),
        draft: filename(r.draft),
        mode: r.mode,
        selection: r.selection === null ? undefined : filename(r.selection),
      };
    }
    case "static": {
      const r = exactRecord(input, [
        "schemaVersion",
        "kind",
        "engine",
        "version",
        "directory",
      ]);
      if (
        typeof r.engine !== "string" ||
        !["postgresql", "mysql", "mariadb", "sqlite"].includes(r.engine) ||
        typeof r.version !== "string" ||
        !/^\d{1,2}(?:\.\d{1,3}){0,2}$/.test(r.version)
      )
        throw Error("M5_SELECTION_ENGINE");
      return {
        kind: "static" as const,
        engine: r.engine,
        version: r.version,
        directory: directory(r.directory),
      };
    }
    case "legacy": {
      const r = exactRecord(input, ["schemaVersion", "kind", "file", "sha256"]);
      return {
        kind: "legacy" as const,
        file: filename(r.file),
        sha256: sha256(r.sha256),
      };
    }
    case "import": {
      const r = exactRecord(input, ["schemaVersion", "kind", "file", "sha256"]);
      return {
        kind: "import" as const,
        file: filename(r.file),
        sha256: sha256(r.sha256),
      };
    }
    default:
      throw Error("M5_SELECTION_KIND");
  }
}
export async function resolveM5Selection(
  root: string,
  input: unknown,
  onTargets?: (targets: readonly (FindingTarget | null)[]) => void,
) {
  const s = parseM5Selection(input);
  switch (s.kind) {
    case "relational":
      return reviewM5RelationalRun(root, s.runId);
    case "runtime":
      return reviewM5RuntimeRun(root, s.runId, s.draft);
    case "workspace":
      return reviewM5Workspace(
        root,
        s.project,
        s.draft,
        s.runId,
        s.mode === "independent",
        s.selection,
      );
    case "static":
      return reviewM5StaticProject(
        root,
        s.engine,
        s.version,
        s.directory,
        onTargets,
      );
    case "legacy":
      return migrateM5OfflineReport(root, s.file, s.sha256);
    case "import": {
      const e = await readM5Report(root, s.file);
      if (e.sha256 !== s.sha256) throw Error("M5_SELECTION_DIGEST");
      return e;
    }
  }
}
export async function readM5Selection(
  root: string,
  file: string,
  onTargets?: (targets: readonly (FindingTarget | null)[]) => void,
) {
  const guard = await rootGuard(root),
    raw = await readLocalJson(guard.selected, filename(file), 16384),
    s = parseM5Selection(raw.value);
  if (
    Object.values(s).some(
      (v) => typeof v === "string" && v.toLowerCase() === file.toLowerCase(),
    )
  )
    throw Error("M5_RECURSIVE_SELECTION");
  const result = await resolveM5Selection(guard.selected, raw.value, onTargets);
  if (
    hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("M5_SELECTION_CHANGED");
  await guard.verify();
  return result;
}

/** Removal is allowed only when the report is reproducible from the selected original
 * sources. Imported/legacy envelopes never grant deletion authority. */
export async function readM5RemovalSelection(root: string, file: string) {
  const guard = await rootGuard(root),
    raw = await readLocalJson(guard.selected, filename(file), 16384),
    s = parseM5Selection(raw.value);
  if (s.kind === "import" || s.kind === "legacy")
    throw Error("M5_REMOVAL_PROVENANCE");
  const result = await readM5Selection(guard.selected, file);
  if (
    hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("M5_SELECTION_CHANGED");
  const r = result.report;
  if (s.kind === "static") {
    if (
      r.targetKind !== "none" ||
      r.executionStatus !== "NOT_RUN" ||
      r.omissions.includes("STATIC_SCOPE_INCOMPLETE") ||
      r.omissions.includes("STATIC_FINDINGS_OMITTED")
    )
      throw Error("M5_REMOVAL_PROTECTED");
  } else if (
    r.executionStatus !== "COMPLETED" ||
    r.cleanup !== "CLEANED" ||
    r.recovery !== "VERIFIED"
  )
    throw Error("M5_REMOVAL_PROTECTED");
  await guard.verify();
  return result;
}
