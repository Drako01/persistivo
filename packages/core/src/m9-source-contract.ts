import { exactRecord, boundedInteger, sha256 } from "./rehearsal-contract.js";

function identifier(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z_][A-Za-z0-9_-]{0,62}$/.test(value)
  )
    throw Error("M9_SOURCE_IDENTIFIER");
  return value;
}
export type M9Source = {
  schemaVersion: 1;
  kind: "persistivo-m9-metadata-source";
  engine: "mongodb" | "sqlserver";
  version: string;
  ip: string;
  port: number;
  database: string;
  scope: string;
  role: string;
  certificateFile: string;
  certificateSha256: string;
  clientSha256: string;
};

export function parseM9Source(input: unknown): M9Source {
  const p = exactRecord(input, [
    "schemaVersion",
    "kind",
    "engine",
    "version",
    "ip",
    "port",
    "database",
    "scope",
    "role",
    "certificateFile",
    "certificateSha256",
    "clientSha256",
  ]);
  if (
    p.schemaVersion !== 1 ||
    p.kind !== "persistivo-m9-metadata-source" ||
    (p.engine !== "mongodb" && p.engine !== "sqlserver") ||
    typeof p.version !== "string" ||
    !(
      p.engine === "mongodb" ? /^8\.0\.\d{1,3}$/ : /^16\.0\.\d{1,6}\.\d{1,5}$/
    ).test(p.version) ||
    typeof p.ip !== "string" ||
    p.ip.length > 45 ||
    !/^[:.0-9a-fA-F]+$/.test(p.ip) ||
    typeof p.certificateFile !== "string" ||
    !/^[A-Za-z0-9_-]{1,80}\.pem$/.test(p.certificateFile)
  )
    throw Error("M9_SOURCE_PROFILE");
  const database = identifier(p.database),
    scope = identifier(p.scope),
    role = identifier(p.role);
  if (
    ["admin", "local", "config", "master", "model", "msdb", "tempdb"].includes(
      database.toLowerCase(),
    ) ||
    ["sa", "root", "dbo", "admin"].includes(role.toLowerCase()) ||
    (p.engine === "mongodb" && scope !== database)
  )
    throw Error("M9_SOURCE_SCOPE");
  return {
    schemaVersion: 1 as const,
    kind: "persistivo-m9-metadata-source" as const,
    engine: p.engine,
    version: p.version,
    ip: p.ip,
    port: boundedInteger(p.port, 1, 65535),
    database,
    scope,
    role,
    certificateFile: p.certificateFile,
    certificateSha256: sha256(p.certificateSha256),
    clientSha256: sha256(p.clientSha256),
  };
}
export function m9SourcePassword(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.length ||
    value.length > 1024 ||
    /[\0\r\n]/.test(value)
  )
    throw Error("M9_SOURCE_PASSWORD");
  return value;
}
