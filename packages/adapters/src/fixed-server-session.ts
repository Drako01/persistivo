import type { M4ExecutionFaultMode } from "../../core/src/m4-policy.js";
import type { OperationFailure } from "../../core/src/operation-failure.js";
import { serverSqlRejection } from "../../core/src/server-runtime-policy.js";
import { randomBytes } from "node:crypto";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { BoundedPsqlSession } from "./fixed-psql-session.js";
import type { CommandOutcome } from "../../core/src/typed-migration-outcome.js";
type Pending = {
  marker: string;
  fault?: M4ExecutionFaultMode;
  resolve: (result: CommandOutcome) => void;
  timer: ReturnType<typeof setTimeout>;
};
const unknown = (): CommandOutcome => ({ kind: "unknown" });
// The client runs in batch mode without reconnect or force. Only compiler-owned
// statements are accepted; a marker is emitted by the same session after each SQL acknowledgement.
export function fixedServerSession(
  child: ChildProcessWithoutNullStreams,
  allowed: readonly string[],
): BoundedPsqlSession {
  const commands = new Set(allowed);
  if (
    !commands.size ||
    commands.size > 160 ||
    [...commands].some((s) => !s || s.length > 8192 || /[\r\n\\;\0]/.test(s))
  )
    throw Error("SERVER_SESSION_PROGRAM");
  let pending: Pending | null = null,
    stdout = "",
    stderr = "",
    ended = false,
    closing = false,
    killed = false,
    exitCode: number | null = null,
    exitSignal: NodeJS.Signals | null = null,
    sqlFailure = false;
  let resolveExit!: () => void;
  const exited = new Promise<void>((resolve) => {
    resolveExit = resolve;
  });
  const finish = (outcome: CommandOutcome) => {
    const p = pending;
    if (!p) return;
    pending = null;
    clearTimeout(p.timer);
    p.resolve(outcome);
  };
  let failure: OperationFailure | undefined;
  const stop = () => {
    killed = true;
    try {
      child.kill("SIGKILL");
    } catch {}
  };
  const invalidate = (reason: OperationFailure = "UNKNOWN") => {
    failure = reason;
    stop();
    finish(unknown());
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
        finish({ kind: "success" });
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
    finish(unknown());
  });
  child.on("close", (code, signal) => {
    ended = true;
    exitCode = code;
    exitSignal = signal;
    if (pending) {
      const state =
        !killed && !signal && code === 1
          ? serverSqlRejection(stderr)
          : undefined;
      // Connection failures are ambiguous, even if the client returns a SQLSTATE.
      if (state) {
        sqlFailure = true;
        finish({ kind: "sql-error", sqlState: state });
      } else {
        failure =
          /(?:server closed the connection|connection (?:reset|lost|refused)|ERROR (?:2002|2003|2006|2013|2055))/i.test(
            stderr,
          )
            ? "DISCONNECTED"
            : "UNKNOWN";
        finish(unknown());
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
        const marker = "persistivo_ack_" + randomBytes(16).toString("hex");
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
          child.stdin.write(sql + ";\nSELECT '" + marker + "';\n", (error) => {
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
        (exitCode === 0 || (exitCode === 1 && sqlFailure))
      );
    },
  };
}
