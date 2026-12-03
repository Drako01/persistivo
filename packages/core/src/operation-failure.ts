export const operationFailures = [
  "SQL",
  "TRANSPORT",
  "DISCONNECTED",
  "TIMEOUT",
  "CANCELLED",
  "OUTPUT_LIMIT",
  "UNKNOWN",
] as const;
export type OperationFailure = (typeof operationFailures)[number];

export class OperationError extends Error {
  constructor(readonly failure: OperationFailure) {
    super("OPERATION_" + failure);
  }
}

/** Classify only known exit metadata; never persist native error text or SQL. */
export function commandFailure(
  error: { code?: unknown; killed?: boolean; signal?: unknown },
  stderr: string,
  cancelled = false,
): OperationFailure {
  if (cancelled || error.code === "ABORT_ERR") return "CANCELLED";
  if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return "OUTPUT_LIMIT";
  if (error.killed && error.signal === "SIGKILL") return "TIMEOUT";
  if (
    /\b(?:2002|2003|2006|2013|2055)\b/.test(stderr.slice(0, 16384)) ||
    /server closed the connection|connection (?:reset|lost|refused)/i.test(
      stderr.slice(0, 16384),
    )
  )
    return "DISCONNECTED";
  if (
    typeof error.code === "string" &&
    ["ENOENT", "EACCES", "EPIPE", "ECONNRESET", "ECONNREFUSED"].includes(
      error.code,
    )
  )
    return "TRANSPORT";
  return "UNKNOWN";
}
