/** Exact version grammar for the M9 engines, defined once.
 *
 * Owned synthetic rehearsal is qualified on MongoDB 8.0 and SQL Server 2022
 * (16.x) only. Declared and captured metadata also accept SQL Server 2025
 * (17.x): source capture requires strict TDS 8.0, which SQL Server 2022 for
 * Linux does not offer. */
export type M9Family = "mongodb" | "sqlserver";

const mongodb = /^8\.0\.(?:0|[1-9]\d{0,2})$/;
const sqlServerRehearsal = /^16\.0\.\d{1,6}\.\d{1,5}$/;
const sqlServerMetadata = /^(?:16|17)\.0\.\d{1,6}\.\d{1,5}$/;

export function isM9RehearsalVersion(
  family: M9Family,
  version: unknown,
): version is string {
  return (
    typeof version === "string" &&
    (family === "mongodb" ? mongodb : sqlServerRehearsal).test(version)
  );
}

export function isM9MetadataVersion(
  family: M9Family,
  version: unknown,
): version is string {
  return (
    typeof version === "string" &&
    (family === "mongodb" ? mongodb : sqlServerMetadata).test(version)
  );
}
