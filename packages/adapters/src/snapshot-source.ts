import { createHash } from "node:crypto";
import type { FindingTarget } from "./finding-targets.js";

export function snapshotSource(
  file: string,
  role: "before" | "after",
  sha256: string,
  bytes: number,
) {
  if (!/^[a-zA-Z0-9_-]{1,80}\.json$/.test(file))
    throw Error("INVALID_JSON_NAME");
  const target: FindingTarget = {
    sourceKind: "snapshot",
    relativePath: file,
    sha256,
    bytes,
    line: 1,
    column: 1,
  };
  return { target, summary: { role, sha256, bytes } };
}

export function bindSnapshotBytes(
  file: string,
  role: "before" | "after",
  bytes: Buffer,
) {
  return snapshotSource(
    file,
    role,
    createHash("sha256").update(bytes).digest("hex"),
    bytes.length,
  );
}
