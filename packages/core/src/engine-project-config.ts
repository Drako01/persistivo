import { exactRecord } from "./rehearsal-contract.js";
import { resolveEngine } from "./engine-registry.js";

export function parseEngineProjectConfig(
  value: unknown,
  requireCandidate = false,
) {
  const r = exactRecord(value, [
    "schemaVersion",
    "engine",
    "version",
    "directory",
    "mode",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.mode !== "offline" ||
    typeof r.version !== "string" ||
    typeof r.directory !== "string" ||
    !/^[A-Za-z0-9_-]{1,80}$/.test(r.directory)
  )
    throw Error("ENGINE_PROJECT_CONFIG");
  const profile = resolveEngine(r.engine).describe(r.version);
  if (requireCandidate && profile.versionStatus !== "candidate")
    throw Error("ENGINE_PROJECT_VERSION");
  return {
    schemaVersion: 1 as const,
    engine: profile.family,
    version: profile.version,
    directory: r.directory,
    mode: "offline" as const,
  };
}
