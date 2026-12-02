import { socketMount } from "../../core/src/runtime-contract.js";
import { archiveMaxBytes } from "../../core/src/independent-recovery-contract.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { hash } from "./runtime-preflight.js";
const archive = "/tmp/persistivo-independent.dump";
const auth = ["-h", socketMount, "-U", "postgres", "-w"] as const;
export const independentProgram = {
  snapshot:
    "SET ROLE persistivo_fixture; SELECT json_build_object('rows',(SELECT json_agg(json_build_array(id,amount,reference) ORDER BY id) FROM persistivo_fixture.orders),'columns',(SELECT json_agg(json_build_array(column_name,data_type,is_nullable) ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema='persistivo_fixture' AND table_name='orders'),'constraints',(SELECT json_agg(pg_get_constraintdef(c.oid) ORDER BY pg_get_constraintdef(c.oid)) FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='persistivo_fixture' AND t.relname='orders'));",
  dump: [
    "pg_dump",
    ...auth,
    "-d",
    "postgres",
    "--schema=persistivo_fixture",
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    "--file",
    archive,
  ],
  read: ["base64", "-w", "0", archive],
  write: ["/bin/sh", "-ec", "umask 077; set -C; base64 -d > " + archive],
  digest: ["sha256sum", archive],
  role: "CREATE ROLE persistivo_fixture NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION; GRANT CREATE ON DATABASE postgres TO persistivo_fixture;",
  restore: [
    "pg_restore",
    ...auth,
    "--dbname",
    "postgres",
    "--exit-on-error",
    "--single-transaction",
    "--no-owner",
    "--no-privileges",
    "--role=persistivo_fixture",
    archive,
  ],
} as const;
// Canonical bounded base64, only PostgreSQL custom archive magic; not an archive authenticity proof.
export function validateArchive(raw: string) {
  if (
    raw.length > Math.ceil(archiveMaxBytes / 3) * 4 ||
    !raw.length ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(raw) ||
    raw.length % 4 !== 0
  )
    throw new Error("INVALID_ARCHIVE");
  const bytes = Buffer.from(raw, "base64");
  if (
    bytes.length > archiveMaxBytes ||
    bytes.length < 5 ||
    bytes.subarray(0, 5).toString("ascii") !== "PGDMP" ||
    bytes.toString("base64") !== raw
  )
    throw new Error("INVALID_ARCHIVE");
  try {
    return { bytes: bytes.length, sha256: hash(bytes) };
  } finally {
    bytes.fill(0);
  }
}
export function verifyArchiveDigest(raw: string, expected: string) {
  return raw.trim() === expected + "  " + archive;
}
export function parseFixtureSnapshot(raw: string) {
  if (Buffer.byteLength(raw) > 16384) throw new Error("SNAPSHOT_LIMIT");
  const d = parseStrictJson(raw);
  if (!d || typeof d !== "object" || Array.isArray(d))
    throw new Error("INVALID_SNAPSHOT");
  const v = d as Record<string, unknown>;
  const rows = [
    [1, 10, "synthetic"],
    [2, 20, "synthetic"],
    [3, 30, "fixed"],
    [4, 40, "fixed"],
  ];
  const cols = [
    ["id", "integer", "NO"],
    ["amount", "integer", "NO"],
    ["reference", "text", "NO"],
  ];
  const constraints = ["CHECK ((amount >= 0))", "PRIMARY KEY (id)"];
  if (
    Object.keys(v).sort().join(",") !== "columns,constraints,rows" ||
    JSON.stringify(v.rows) !== JSON.stringify(rows) ||
    JSON.stringify(v.columns) !== JSON.stringify(cols) ||
    JSON.stringify(v.constraints) !== JSON.stringify(constraints)
  )
    throw new Error("FIXTURE_SNAPSHOT_MISMATCH");
  return {
    sha256: hash(
      JSON.stringify({
        rows: v.rows,
        columns: v.columns,
        constraints: v.constraints,
      }),
    ),
    rows: rows.length,
    columns: cols.length,
    constraints: constraints.length,
  };
}
