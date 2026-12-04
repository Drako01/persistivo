import type { CompiledCheck } from "../../core/src/relational-plan.js";
import type { BoundedPsqlSession } from "./fixed-psql-session.js";
import { DockerSqlError } from "./docker-local.js";
import { serverCheckMetric } from "./integrity-projection.js";

export async function postgresLockProbe(
  check: CompiledCheck,
  transport: {
    query: (sql: string) => Promise<string>;
    open: (allowed: readonly string[]) => Promise<BoundedPsqlSession>;
    active: () => Promise<void>;
    remaining: () => number;
    cancelled: () => boolean;
    waiting?: () => void;
  },
) {
  if (
    !check.lockProbe ||
    serverCheckMetric(check, await transport.query(check.sql), "|") !== 1
  )
    return null;
  await transport.active();
  const { sql, holdSql, timeoutMs } = check.lockProbe;
  const session = await transport.open(["BEGIN", holdSql, "ROLLBACK"]);
  let actual: number | null = null;
  const watcher = setInterval(() => {
    if (transport.cancelled() || transport.remaining() < 1) session.abort?.();
  }, 50);
  try {
    for (const statement of ["BEGIN", holdSql]) {
      await transport.active();
      if (
        (
          await session.execute(
            statement,
            Math.max(1, Math.min(5000, transport.remaining())),
          )
        ).kind !== "success"
      )
        throw Error("M4_LOCK_HOLDER_UNKNOWN");
    }
    try {
      transport.waiting?.();
      await transport.query("SET lock_timeout='" + timeoutMs + "ms'; " + sql);
      actual = 0;
    } catch (error) {
      if (error instanceof DockerSqlError && error.sqlState === "55P03")
        actual = 1;
    }
    if (
      (
        await session.execute(
          "ROLLBACK",
          Math.max(1, Math.min(5000, transport.remaining())),
        )
      ).kind !== "success"
    )
      actual = null;
  } catch {
    actual = null;
  } finally {
    clearInterval(watcher);
    if (!(await session.close().catch(() => false))) actual = null;
  }
  await transport.active();
  return actual;
}
