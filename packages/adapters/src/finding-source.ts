import { createHash } from "node:crypto";
import { checkedPath } from "./framework-analysis.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { join } from "node:path";
import { rootGuard } from "./runtime-journal-store.js";
import { limits } from "../../core/src/migrations.js";
import {
  integer,
  digest,
  pathOk,
  type FindingTarget,
} from "./finding-targets.js";
export { findingTargets, type FindingTarget } from "./finding-targets.js";
export async function readFindingSource(root: string, target: FindingTarget) {
  const snapshot = target.sourceKind === "snapshot";
  if (
    (snapshot
      ? !/^[a-zA-Z0-9_-]{1,80}\.json$/.test(target.relativePath)
      : target.sourceKind !== undefined || !pathOk(target.relativePath)) ||
    !digest(target.sha256) ||
    !integer(target.bytes, 0, limits.bytes) ||
    !integer(target.line, 1, limits.bytes) ||
    !integer(target.column, 1, limits.bytes)
  )
    throw Error("FINDING_SOURCE_INVALID");
  const guard = await rootGuard(root),
    path = snapshot
      ? join(guard.selected, target.relativePath)
      : await checkedPath(guard.selected, target.relativePath);
  const raw = snapshot
    ? (await readLocalJson(guard.selected, target.relativePath, target.bytes))
        .bytes
    : await readBounded(path, target.bytes);
  if (
    raw.length !== target.bytes ||
    createHash("sha256").update(raw).digest("hex") !== target.sha256
  )
    throw Error("FINDING_SOURCE_CHANGED");
  if (
    !snapshot &&
    (await checkedPath(guard.selected, target.relativePath)) !== path
  )
    throw Error("FINDING_SOURCE_CHANGED");
  await guard.verify();
  const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(raw),
    lines = text.split(/\r\n|\r|\n/);
  if (
    target.line > lines.length ||
    target.column > lines[target.line - 1]!.length + 1
  )
    throw Error("FINDING_LOCATION_CHANGED");
  return { path, text, line: target.line, column: target.column };
}
