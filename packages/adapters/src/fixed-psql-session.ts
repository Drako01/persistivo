import type { M4ExecutionFaultMode } from "../../core/src/m4-policy.js";
import type { OperationFailure } from "../../core/src/operation-failure.js";
import { randomBytes } from "node:crypto";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { CommandOutcome } from "../../core/src/typed-migration-outcome.js";
export type BoundedPsqlSession = {
  execute: (
    sql: string,
    timeoutMs: number,
    fault?: M4ExecutionFaultMode,
  ) => Promise<CommandOutcome>;
  close: () => Promise<boolean>;
  abort?: () => void;
  failureReason?: () => OperationFailure | undefined;
};
// Preserve the exact reviewed invocation across the local transport guard.
export function guardedSessionExecution(
  session: BoundedPsqlSession,
  verify: () => Promise<void>,
): BoundedPsqlSession["execute"] {
  return async (sql, timeoutMs, fault) => {
    await verify();
    return session.execute(sql, timeoutMs, fault);
  };
}

type Pending = {
  marker: string;
  fault?: M4ExecutionFaultMode;
  resolve: (outcome: CommandOutcome) => void;
  timer: ReturnType<typeof setTimeout>;
};
const unknown = (): CommandOutcome => ({ kind: "unknown" });
// One owned psql subprocess; each fixed statement is acknowledged with an unpredictable
// line marker only after psql finishes it. ON_ERROR_STOP must be enabled by the caller.
export function fixedPsqlSession(
  child: ChildProcessWithoutNullStreams,
  allowed: readonly string[],
): BoundedPsqlSession {
  const commands = new Set(allowed);
  if (
    !commands.size ||
    commands.size > 128 ||
    [...commands].some((s) => !s || s.length > 1024 || /[\r\n\\;\0]/.test(s))
  )
    throw Error("UNSAFE_FIXED_SESSION_PROGRAM");
  let ended = false,
    exitCode: number | null = null,
    exitSignal: NodeJS.Signals | null = null,
    stderr = "",
    stdout = "",
    pending: Pending | null = null,
    closing = false,
    killed = false,
    knownSqlError = false;
  let resolveExit!: () => void;
  const exited = new Promise<void>((resolve) => {
    resolveExit = resolve;
  });
  let failure: OperationFailure | undefined;
  const stop = () => {
    killed = true;
    try {
      child.kill("SIGKILL");
    } catch {}
  };
  const complete = (outcome: CommandOutcome) => {
    if (!pending) return;
    const p = pending;
    pending = null;
    clearTimeout(p.timer);
    p.resolve(outcome);
  };
  const invalidate = (reason: OperationFailure = "UNKNOWN") => {
    failure = reason;
    stop();
    complete(unknown());
  };
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
    if (Buffer.byteLength(stdout) > 16384) {
      invalidate("OUTPUT_LIMIT");
      return;
    }
    if (pending && stdout.split(/\r?\n/).includes(pending.marker)) {
      if (pending.fault) return; // Explicit fixture: lose acknowledgement, never report success.
      const lines = stdout.split(/\r?\n/).filter(Boolean);
      if (lines.length === 1 && stderr === "") {
        stdout = "";
        complete({ kind: "success" });
      } else invalidate();
    }
  });
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
    if (Buffer.byteLength(stderr) > 16384) invalidate("OUTPUT_LIMIT");
  });
  child.stdin.on("error", () => {
    if (!ended && !closing) invalidate("TRANSPORT");
  });
  child.on("error", () => {
    failure = "TRANSPORT";
    killed = true;
    complete(unknown());
  });
  child.on("close", (code, signal) => {
    ended = true;
    exitCode = code;
    exitSignal = signal;
    if (pending) {
      const match =
        !killed && !signal && code === 3
          ? /^ERROR:\s+([0-9A-Z]{5}):/m.exec(stderr)
          : null;
      if (match) {
        knownSqlError = true;
        complete({ kind: "sql-error", sqlState: match[1]! });
      } else {
        failure =
          /(?:server closed the connection|connection (?:reset|lost|refused)|ERROR (?:2002|2003|2006|2013|2055))/i.test(
            stderr,
          )
            ? "DISCONNECTED"
            : "UNKNOWN";
        complete(unknown());
      }
    }
    resolveExit();
  });
  return {
    failureReason: () => failure,
    abort() {
      if (!ended && !closing) invalidate("CANCELLED");
    },
    execute(sql, timeoutMs, fault) {
      if (
        ended ||
        pending ||
        closing ||
        killed ||
        !commands.has(sql) ||
        !Number.isSafeInteger(timeoutMs) ||
        timeoutMs < 1 ||
        timeoutMs > 60000
      )
        return Promise.resolve(unknown());
      stdout = "";
      stderr = "";
      failure = undefined;
      return new Promise((resolve) => {
        const marker = "persistivo_" + randomBytes(16).toString("hex");
        pending = {
          marker,
          resolve,
          ...(fault ? { fault } : {}),
          timer: setTimeout(
            () =>
              invalidate(fault === "disconnect" ? "DISCONNECTED" : "TIMEOUT"),
            fault ? Math.min(timeoutMs, 100) : timeoutMs,
          ),
        };
        try {
          child.stdin.write(sql + ";\n\\echo " + marker + "\n", (error) => {
            if (pending?.marker === marker && fault === "disconnect" && !error)
              invalidate("DISCONNECTED");
          });
        } catch {
          invalidate();
        }
      });
    },
    async close() {
      if (pending) invalidate();
      closing = true;
      if (!ended) child.stdin.end();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finished = await Promise.race([
        exited.then(() => true),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => {
            stop();
            resolve(false);
          }, 10000);
        }),
      ]);
      if (timer) clearTimeout(timer);
      return (
        finished &&
        !killed &&
        !exitSignal &&
        (exitCode === 0 || (exitCode === 3 && knownSqlError))
      );
    },
  };
}
