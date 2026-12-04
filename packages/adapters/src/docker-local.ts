import {
  commandFailure,
  OperationError,
} from "../../core/src/operation-failure.js";
import { selectLocalDockerBinary } from "./docker-binary.js";
import { serverSqlRejectionDetails } from "../../core/src/server-runtime-policy.js";
import { fixedServerSession } from "./fixed-server-session.js";
import {
  serverClientArgs,
  type ServerPolicy,
} from "../../core/src/server-runtime-policy.js";
import { execFile, spawn } from "node:child_process";
import {
  fixedPsqlSession,
  type BoundedPsqlSession,
} from "./fixed-psql-session.js";
import { statementProgram } from "./statement-program.js";
import {
  exactContainerId,
  socketMount,
} from "../../core/src/runtime-contract.js";
import { lstat, mkdtemp, realpath, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export class DockerSqlError extends Error {
  constructor(
    readonly sqlState: string,
    readonly engineCode?: string,
  ) {
    super("DOCKER_SQL_ERROR");
  }
}
export type DockerCommand = (
  args: readonly string[],
  timeoutMs: number,
  input?: string,
  signal?: AbortSignal,
) => Promise<string>;
const socket = "/run/docker.sock";
export type DockerStatementOpen = (id: string) => Promise<BoundedPsqlSession>;
export type DockerWorkspaceOpen = (
  id: string,
  allowed: readonly string[],
) => Promise<BoundedPsqlSession>;
export type DockerServerOpen = (
  policy: ServerPolicy,
  id: string,
  allowed: readonly string[],
) => Promise<BoundedPsqlSession>;
export async function withLocalDocker<T>(
  fn: (
    run: DockerCommand,
    openStatements: DockerStatementOpen,
    openWorkspace: DockerWorkspaceOpen,
    openServer: DockerServerOpen,
  ) => Promise<T>,
): Promise<T> {
  if (process.platform !== "linux") throw new Error("LOCAL_LINUX_REQUIRED");
  const sock = await lstat(socket);
  if (!sock.isSocket() || sock.uid !== 0 || (await realpath(socket)) !== socket)
    throw new Error("LOCAL_DOCKER_UNVERIFIED");
  const selected = await selectLocalDockerBinary();
  const binary = selected.path;
  const dir = await mkdtemp(join(tmpdir(), "persistivo-docker-"));
  const assertLocal = async () => {
    await selected.verify();
    const current = await lstat(socket);
    if (
      !current.isSocket() ||
      current.uid !== 0 ||
      current.dev !== sock.dev ||
      current.ino !== sock.ino ||
      (await realpath(socket)) !== socket
    )
      throw new Error("DOCKER_SOCKET_CHANGED");
  };
  const run: DockerCommand = async (args, timeoutMs, input, signal) => {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000)
      throw new Error("DOCKER_TIMEOUT_LIMIT");
    if (
      input !== undefined &&
      (Buffer.byteLength(input) > 524288 ||
        args[0] !== "container" ||
        args[1] !== "exec" ||
        args[2] !== "-i")
    )
      throw new Error("DOCKER_INPUT_LIMIT");
    await assertLocal();
    return new Promise((resolve, reject) => {
      const child = execFile(
        binary,
        ["--config", dir, "--host", "unix://" + socket, ...args],
        {
          cwd: dir,
          env: { PATH: "/usr/bin:/bin", HOME: dir, LANG: "C", LC_ALL: "C" },
          shell: false,
          signal,
          timeout: timeoutMs,
          killSignal: "SIGKILL",
          maxBuffer: 1024 * 1024,
          encoding: "utf8",
        },
        (err, stdout, stderr) => {
          if (!err) {
            resolve(stdout);
            return;
          }
          const serverState =
            args[0] === "container" &&
            args[1] === "exec" &&
            ["mysql", "mariadb"].includes(args[3] ?? "") &&
            !err.killed &&
            !err.signal &&
            Number(err.code) === 1
              ? serverSqlRejectionDetails(stderr)
              : undefined;
          const sqlState =
            args[0] === "container" &&
            args[1] === "exec" &&
            args[3] === "psql" &&
            args.includes("VERBOSITY=verbose") &&
            !err.killed &&
            !err.signal &&
            [1, 3].includes(Number(err.code))
              ? /^ERROR:\s+([0-9A-Z]{5}):/m.exec(stderr)?.[1]
              : undefined;
          const state = sqlState ?? serverState?.sqlState;
          reject(
            state
              ? new DockerSqlError(state, serverState?.engineCode)
              : new OperationError(
                  commandFailure(err, stderr, signal?.aborted),
                ),
          );
        },
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(input);
    });
  };
  const openSessions = new Set<BoundedPsqlSession>();
  let sessionOpen = false;
  const openSession = async (
    input: string,
    allowed: readonly string[],
    role: "postgres" | "persistivo_workspace",
  ) => {
    const id = exactContainerId(input);
    if (sessionOpen) throw Error("DOCKER_SESSION_BUSY");
    sessionOpen = true;
    try {
      await assertLocal();
      const child = spawn(
        binary,
        [
          "--config",
          dir,
          "--host",
          "unix://" + socket,
          "container",
          "exec",
          "-i",
          id,
          "psql",
          "-X",
          "-w",
          "-q",
          "-A",
          "-t",
          "-v",
          "ON_ERROR_STOP=1",
          "-v",
          "VERBOSITY=verbose",
          "-h",
          socketMount,
          "-U",
          role,
          "-d",
          "postgres",
        ],
        {
          cwd: dir,
          env: { PATH: "/usr/bin:/bin", HOME: dir, LANG: "C", LC_ALL: "C" },
          shell: false,
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      const session = fixedPsqlSession(child, allowed);
      const wrapped: BoundedPsqlSession = {
        execute: async (sql, timeoutMs) => {
          await assertLocal();
          return session.execute(sql, timeoutMs);
        },
        abort: () => session.abort?.(),
        failureReason: () => session.failureReason?.(),
        close: async () => {
          try {
            return await session.close();
          } finally {
            openSessions.delete(wrapped);
            sessionOpen = false;
          }
        },
      };
      openSessions.add(wrapped);
      return wrapped;
    } catch (e) {
      sessionOpen = false;
      throw e;
    }
  };
  const openStatements: DockerStatementOpen = (id) =>
    openSession(
      id,
      statementProgram()
        .steps.filter((s) => s.sql && !s.snapshot)
        .map((s) => s.sql!),
      "postgres",
    );
  const openWorkspace: DockerWorkspaceOpen = (id, allowed) =>
    openSession(id, allowed, "persistivo_workspace");
  const openServer: DockerServerOpen = async (policy, input, allowed) => {
    const id = exactContainerId(input);
    if (sessionOpen) throw Error("DOCKER_SESSION_BUSY");
    sessionOpen = true;
    try {
      await assertLocal();
      const args = serverClientArgs(policy, id, "persistivo_runner", true);
      args.splice(args.length - 1, 0, "--unbuffered");
      const child = spawn(
        binary,
        ["--config", dir, "--host", "unix://" + socket, ...args],
        {
          cwd: dir,
          env: { PATH: "/usr/bin:/bin", HOME: dir, LANG: "C", LC_ALL: "C" },
          shell: false,
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      const session = fixedServerSession(child, allowed);
      const wrapped: BoundedPsqlSession = {
        execute: async (sql, timeout) => {
          await assertLocal();
          return session.execute(sql, timeout);
        },
        abort: () => session.abort?.(),
        failureReason: () => session.failureReason?.(),
        close: async () => {
          try {
            return await session.close();
          } finally {
            openSessions.delete(wrapped);
            sessionOpen = false;
          }
        },
      };
      openSessions.add(wrapped);
      return wrapped;
    } catch (e) {
      sessionOpen = false;
      throw e;
    }
  };
  try {
    return await fn(run, openStatements, openWorkspace, openServer);
  } finally {
    for (const session of openSessions)
      await session.close().catch(() => false);
    await rmdir(dir).catch(() => {});
  }
}
