export type RelationalFailure =
  | "UNSUPPORTED"
  | "STALE"
  | "APPROVAL_DENIED"
  | "INTERRUPTED"
  | "IDENTITY"
  | "TLS"
  | "AUTH"
  | "PRIVILEGES"
  | "CONNECTION"
  | "CLIENT"
  | "INTEGRITY"
  | "JOURNAL"
  | "UNCERTAIN"
  | "BLOCKED";
// Only emit fixed reason codes. Never expose external exception messages, SQL or paths.
export function relationalFailure(error: unknown): RelationalFailure {
  const m = error instanceof Error ? error.message : "";
  if (m.length > 96 || !/^[A-Z_]+$/.test(m)) return "BLOCKED";
  if (
    [
      "SERVER_VERSION_UNSUPPORTED",
      "SQLITE_VERSION_UNSUPPORTED",
      "RELATIONAL_VERSION_UNSUPPORTED",
      "UNSUPPORTED_ENGINE",
      "RELATIONAL_ADAPTER_UNSUPPORTED",
      "SQLITE_BACKUP_UNSUPPORTED",
      "OWNERSHIP_STORE_LINUX_REQUIRED",
      "SERVER_ENGINE_UNSUPPORTED",
    ].includes(m)
  )
    return "UNSUPPORTED";
  if (
    [
      "SERVER_PLAN_CHANGED",
      "SQLITE_PLAN_CHANGED",
      "OWNERSHIP_RECOVERY_STALE",
      "SOURCE_CHANGED",
      "SOURCE_SET_CHANGED",
      "STATIC_REVIEW_INPUT_CHANGED",
      "ENGINE_CONFIG_CHANGED",
      "ENGINE_POLICY_CHANGED",
      "ENGINE_LEDGER_CHANGED",
      "FRAMEWORK_LEDGER_CHANGED",
      "FRAMEWORK_SOURCE_CHANGED",
      "CATALOG_CHANGED",
      "FINDING_SOURCE_CHANGED",
      "WORKSPACE_STALE",
      "OWNED_APPROVAL_STALE",
    ].includes(m)
  )
    return "STALE";
  if (
    [
      "SERVER_APPROVAL_DENIED",
      "SQLITE_APPROVAL_DENIED",
      "OWNERSHIP_RECOVERY_DENIED",
      "OWNED_APPROVAL_DENIED",
    ].includes(m)
  )
    return "APPROVAL_DENIED";
  if (
    [
      "SERVER_INTERRUPTED",
      "SQLITE_RUN_INTERRUPTED",
      "SERVER_METADATA_BLOCKED_CANCELLED",
    ].includes(m)
  )
    return "INTERRUPTED";
  if (
    [
      "SERVER_TARGET_ISOLATION",
      "SERVER_TARGET_STATE",
      "SERVER_IMAGE_UNVERIFIED",
      "SERVER_DAEMON_CHANGED",
      "SQLITE_TARGET_IDENTITY",
      "SQLITE_TARGET_CHANGED",
      "OWNERSHIP_DIRECTORY_CHANGED",
      "OWNERSHIP_FILE_CHANGED",
      "OWNERSHIP_UNVERIFIED_RESIDUAL",
      "OWNERSHIP_RECOVERY_BLOCKED",
      "OWNERSHIP_TARGET_CHANGED",
      "SERVER_CLEANUP_OWNERSHIP",
      "SQLITE_BACKUP_IDENTITY",
      "SERVER_LIVE_ISOLATION",
      "SERVER_LIVE_MOUNTS",
      "SERVER_LIVE_BUDGETS",
    ].includes(m)
  )
    return "IDENTITY";
  if (m === "SERVER_METADATA_BLOCKED_TLS") return "TLS";
  if (m === "SERVER_METADATA_BLOCKED_AUTH") return "AUTH";
  if (
    [
      "SERVER_METADATA_BLOCKED_PRIVILEGES",
      "SERVER_ROLE_GRANTS",
      "SERVER_ROLE_MISMATCH",
    ].includes(m)
  )
    return "PRIVILEGES";
  if (m === "SERVER_METADATA_BLOCKED_CONNECTION" || m === "SERVER_NOT_READY")
    return "CONNECTION";
  if (
    [
      "SERVER_METADATA_BLOCKED_CLIENT",
      "SERVER_METADATA_BLOCKED_CLIENT_OPTIONS",
      "SERVER_METADATA_BLOCKED_CATALOG_COMPATIBILITY",
      "SERVER_SESSION_POLICY_MISMATCH",
      "SERVER_PROFILE_MISMATCH",
      "SQLITE_TARGET_PROFILE",
    ].includes(m)
  )
    return "CLIENT";
  if (
    [
      "SQLITE_STAGE_MISMATCH",
      "SQLITE_STATEMENT_FAILED",
      "SERVER_STATEMENT_FAILED",
      "SQLITE_METRIC_INVALID",
    ].includes(m)
  )
    return "INTEGRITY";
  if (
    [
      "RELATIONAL_EVIDENCE_UNBOUND",
      "RELATIONAL_JOURNAL_CHAIN",
      "RELATIONAL_EVIDENCE_CHECK",
      "RELATIONAL_EVIDENCE_CONTRADICTION",
    ].includes(m)
  )
    return "JOURNAL";
  if (
    [
      "SERVER_STATEMENT_UNCERTAIN",
      "SERVER_SESSION_UNCERTAIN",
      "SQLITE_STATEMENT_UNKNOWN",
      "SQLITE_CLEANUP_CHECKPOINT",
    ].includes(m)
  )
    return "UNCERTAIN";
  return "BLOCKED";
}
