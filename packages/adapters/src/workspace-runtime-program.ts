import {
  workspaceRole,
  workspaceSchema,
} from "../../core/src/workspace-sql.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { psqlArguments } from "./postgres-runtime-program.js";
import { hash } from "./runtime-preflight.js";
import type { buildWorkspacePlan } from "./workspace-plan.js";

type Model = Awaited<ReturnType<typeof buildWorkspacePlan>>["model"];
// These commands are fixed by the program, never read from workspace SQL.
export const workspaceSetup = [
  "REVOKE CREATE ON SCHEMA public FROM PUBLIC",
  "REVOKE TEMP ON DATABASE postgres FROM PUBLIC",
  "CREATE ROLE persistivo_workspace LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS",
  "CREATE SCHEMA persistivo_workspace AUTHORIZATION persistivo_workspace",
  "ALTER ROLE persistivo_workspace SET search_path TO pg_catalog",
] as const;
export const workspaceRoleProbe = `SELECT current_user,session_user,
 (NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls AND NOT rolinherit AND rolcanlogin),
 NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid),
 NOT has_database_privilege(current_user,current_database(),'TEMP'),
 NOT has_database_privilege(current_user,current_database(),'CREATE'),
 NOT has_schema_privilege(current_user,'public','CREATE'),
 NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname NOT IN ('persistivo_workspace') AND has_schema_privilege(current_user,oid,'CREATE')),
 (has_schema_privilege(current_user,'persistivo_workspace','USAGE') AND has_schema_privilege(current_user,'persistivo_workspace','CREATE')),
 current_setting('search_path')
 FROM pg_roles WHERE rolname=current_user`;
export const workspaceRoleExpected = [
  workspaceRole,
  workspaceRole,
  "t",
  "t",
  "t",
  "t",
  "t",
  "t",
  "t",
  "pg_catalog",
].join("|");
export function restrictedWorkspaceArgs(id: string, query: string) {
  const args = psqlArguments(id, query);
  const at = args.indexOf("-U");
  args[at + 1] = workspaceRole;
  if (query.startsWith("SET lock_timeout="))
    args.splice(args.length - 2, 0, "-v", "VERBOSITY=verbose");
  return args;
}
export const workspaceSnapshotQuery = `
WITH tables AS (
 SELECT c.oid,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='persistivo_workspace' AND c.relkind='r'
), cols AS (
 SELECT t.oid,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull,
 EXISTS(SELECT 1 FROM pg_constraint p WHERE p.conrelid=t.oid AND p.contype='p' AND p.conkey=ARRAY[a.attnum]) AS primary_key,
 EXISTS(SELECT 1 FROM pg_constraint p WHERE p.conrelid=t.oid AND p.contype='u' AND p.conkey=ARRAY[a.attnum]) AS unique_key
 FROM tables t JOIN pg_attribute a ON a.attrelid=t.oid WHERE a.attnum>0 AND NOT a.attisdropped
), indexes AS (
 SELECT i.relname AS name,t.relname AS table_name,x.indisunique,x.indisvalid,
 ARRAY(SELECT a.attname FROM unnest(x.indkey) WITH ORDINALITY k(num,pos)
 JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.num ORDER BY k.pos) AS columns
 FROM tables t JOIN pg_index x ON x.indrelid=t.oid JOIN pg_class i ON i.oid=x.indexrelid
 WHERE NOT EXISTS(SELECT 1 FROM pg_constraint p WHERE p.conindid=i.oid)
)
SELECT json_build_object(
 'tables',COALESCE((SELECT json_agg(json_build_object('table',t.relname,'columns',
 COALESCE((SELECT json_agg(json_build_object('name',c.attname,'type',c.type,'notNull',c.attnotnull,'primary',c.primary_key,'unique',c.unique_key) ORDER BY c.attname COLLATE "C") FROM cols c WHERE c.oid=t.oid),'[]'::json)) ORDER BY t.relname COLLATE "C") FROM tables t),'[]'::json),
 'indexes',COALESCE((SELECT json_agg(json_build_object('name',name,'table',table_name,'columns',columns,'unique',indisunique,'valid',indisvalid) ORDER BY name COLLATE "C") FROM indexes),'[]'::json)
)`;
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export function expectedWorkspaceSnapshot(model: Model) {
  return {
    tables: model.tables
      .map((t) => ({
        table: t.table,
        columns: t.columns
          .map((c) => ({
            name: c.name,
            type: c.type.replace(/^varchar\(/, "character varying("),
            notNull: c.notNull,
            primary: c.primary,
            unique: c.unique,
          }))
          .sort((a, b) => byName(a.name, b.name)),
      }))
      .sort((a, b) => byName(a.table, b.table)),
    indexes: model.indexes
      .map((i) => ({
        name: i.name,
        table: i.table,
        columns: i.columns,
        unique: i.unique,
        valid: true,
      }))
      .sort((a, b) => byName(a.name, b.name)),
  };
}
export function observeWorkspaceSnapshot(raw: string, expected: Model) {
  if (Buffer.byteLength(raw) > 262144) throw Error("WORKSPACE_SNAPSHOT_LIMIT");
  const observed = parseStrictJson(raw.trim());
  const canonical = JSON.stringify(observed),
    wanted = JSON.stringify(expectedWorkspaceSnapshot(expected));
  return {
    sha256: hash(canonical),
    expectedSha256: hash(wanted),
    matched: canonical === wanted,
  };
}
export const emptyWorkspaceModel: Model = { tables: [], indexes: [] };
export const workspaceRuntimePolicy = "workspace-postgres16-rehearsal-v1";
export const workspaceRuntimeSchema = workspaceSchema;
