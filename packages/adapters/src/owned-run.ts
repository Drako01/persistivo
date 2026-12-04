import { randomBytes } from "node:crypto";
import { lstat, open, opendir, unlink, realpath } from "node:fs/promises";
import { join } from "node:path";
import { rootGuard } from "./runtime-journal-store.js";

// Every contender publishes its own unique claim before checking competitors.
// A competing live claim blocks entry. A dead claim never grants cleanup authority.
const activeRoots = new Map<string, () => Promise<void>>();

/** Check the exact live claim again before any new owned effect. */
export async function verifyOwnedRun(root: string) {
  const guard = await rootGuard(root);
  const verify = activeRoots.get(guard.selected);
  if (!verify) throw Error("OWNED_RUN_CLAIM_MISSING");
  await verify();
}
const claim = /^\.persistivo-owned-run-([1-9]\d{0,9})-([a-f0-9]{32})\.lock$/;
function gone(pid: number) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ESRCH";
  }
}

export async function withOwnedRun<T>(
  root: string,
  operation: () => Promise<T>,
): Promise<T> {
  const guard = await rootGuard(root);
  if (activeRoots.has(guard.selected)) throw Error("OWNED_RUN_BUSY");
  activeRoots.set(guard.selected, async () => {
    throw Error("OWNED_RUN_CLAIM_MISSING");
  });
  const name =
    ".persistivo-owned-run-" +
    process.pid +
    "-" +
    randomBytes(16).toString("hex") +
    ".lock";
  const path = join(guard.selected, name);
  let own: { dev: bigint; ino: bigint } | undefined;
  const verifyOwn = async () => {
    await guard.verify();
    const s = await lstat(path, { bigint: true }).catch(() => {
      throw Error("OWNED_RUN_CLAIM_CHANGED");
    });
    if (
      !own ||
      !s.isFile() ||
      s.isSymbolicLink() ||
      s.nlink !== 1n ||
      (await realpath(path)) !== path
    )
      throw Error("OWNED_RUN_CLAIM_CHANGED");
    const h = await open(path, "r");
    try {
      const actual = await h.stat({ bigint: true });
      if (
        !actual.isFile() ||
        actual.ino === 0n ||
        actual.nlink !== 1n ||
        actual.dev !== own.dev ||
        actual.ino !== own.ino ||
        actual.size !== 0n ||
        (process.platform !== "win32" &&
          (s.dev !== actual.dev || s.ino !== actual.ino))
      )
        throw Error("OWNED_RUN_CLAIM_CHANGED");
    } finally {
      await h.close();
    }
  };
  try {
    await guard.verify();
    const h = await open(path, "wx", 0o600);
    try {
      own = await h.stat({ bigint: true });
      await h.sync();
    } finally {
      await h.close();
    }
    await verifyOwn();
    let seen = 0,
      self = false;
    for await (const entry of await opendir(guard.selected)) {
      if (++seen > 10000) throw Error("OWNED_RUN_ROOT_LIMIT");
      if (!entry.name.startsWith(".persistivo-owned-run-")) continue;
      const parsed = claim.exec(entry.name);
      if (!parsed || !entry.isFile() || entry.isSymbolicLink())
        throw Error("OWNED_RUN_CLAIM_UNSAFE");
      if (entry.name === name) {
        self = true;
        continue;
      }
      const pid = Number(parsed[1]);
      if (!Number.isSafeInteger(pid) || pid > 2147483647 || !gone(pid))
        throw Error("OWNED_RUN_BUSY");
    }
    if (!self) throw Error("OWNED_RUN_CLAIM_CHANGED");
    await verifyOwn();
    activeRoots.set(guard.selected, verifyOwn);
    const result = await operation();
    await verifyOwn();
    return result;
  } finally {
    try {
      if (own) {
        await verifyOwn();
        await unlink(path);
      }
    } finally {
      activeRoots.delete(guard.selected);
    }
  }
}
