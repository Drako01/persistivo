import { declaredPostgres } from "./migrations.js";
export type ProjectConfig = {
  schemaVersion: 1;
  engine: "postgresql";
  version: string;
  directory: string;
  mode: "offline";
};
export function parseProjectConfig(input: unknown): ProjectConfig {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    throw new Error("INVALID_CONFIG");
  const row = input as Record<string, unknown>;
  const keys = ["schemaVersion", "engine", "version", "directory", "mode"];
  if (
    Object.keys(row).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(row, k))
  )
    throw new Error("INVALID_CONFIG_FIELDS");
  if (
    row.schemaVersion !== 1 ||
    row.engine !== "postgresql" ||
    row.mode !== "offline" ||
    typeof row.version !== "string" ||
    typeof row.directory !== "string" ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(row.directory)
  )
    throw new Error("INVALID_CONFIG");
  declaredPostgres(row.version);
  return {
    schemaVersion: 1,
    engine: "postgresql",
    version: row.version,
    directory: row.directory,
    mode: "offline",
  };
}
