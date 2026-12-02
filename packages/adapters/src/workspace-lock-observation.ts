// Only aggregate locks for the dedicated owned workspace role; no SQL, PID or object names leave the adapter.
export const workspaceLockQuery =
  "SELECT count(*)::integer,count(*) FILTER (WHERE NOT l.granted)::integer FROM pg_catalog.pg_locks l JOIN pg_catalog.pg_stat_activity a ON a.pid=l.pid WHERE a.usename='persistivo_workspace' AND a.datname=current_database() AND a.pid<>pg_backend_pid()";
export function parseWorkspaceLocks(raw: string) {
  const m = /^(0|[1-9]\d{0,5})\|(0|[1-9]\d{0,5})$/.exec(raw.trim());
  if (!m) throw Error("WORKSPACE_LOCK_OBSERVATION_INVALID");
  const total = Number(m[1]),
    waiting = Number(m[2]);
  if (waiting > total) throw Error("WORKSPACE_LOCK_OBSERVATION_INVALID");
  return { total, waiting };
}
