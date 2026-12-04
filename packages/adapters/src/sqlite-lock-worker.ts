import { parentPort, workerData } from "node:worker_threads";
import { lstat, realpath, open } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

async function contend() {
  const { path, dev, ino, timeoutMs } = workerData as {
    path: string;
    dev: string;
    ino: string;
    timeoutMs: number;
  };
  if (
    !parentPort ||
    typeof path !== "string" ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 100 ||
    timeoutMs > 2000
  )
    throw Error("M4_SQLITE_LOCK_SHAPE");
  const verify = async () => {
    const info = await lstat(path, { bigint: true });
    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      info.nlink !== 1n ||
      info.size > 67108864n ||
      (await realpath(path)) !== path
    )
      throw Error("SQLITE_TARGET_CHANGED");
    const handle = await open(path, "r");
    try {
      const actual = await handle.stat({ bigint: true });
      if (
        String(actual.dev) !== dev ||
        String(actual.ino) !== ino ||
        actual.nlink !== 1n ||
        actual.size !== info.size
      )
        throw Error("SQLITE_TARGET_CHANGED");
    } finally {
      await handle.close();
    }
  };
  await verify();
  const db = new DatabaseSync(path, {
    allowExtension: false,
    enableForeignKeyConstraints: true,
  });
  let actual: number | null = null;
  try {
    db.exec("PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=" + timeoutMs);
    await verify();
    parentPort.postMessage({ kind: "waiting" });
    try {
      db.exec("BEGIN IMMEDIATE;");
      db.exec("ROLLBACK;");
      actual = 0;
    } catch (error) {
      if ((error as { errcode?: number }).errcode === 5) actual = 1;
    }
  } finally {
    db.close();
  }
  await verify();
  parentPort.postMessage({ kind: "observed", actual });
}
if (parentPort)
  void contend().catch(() =>
    parentPort?.postMessage({ kind: "observed", actual: null }),
  );
