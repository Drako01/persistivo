import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, open, opendir, realpath, unlink } from "node:fs/promises";
import { join } from "node:path";

type Store = { dir: string; verify: () => Promise<void> };

/** A crashed write may leave a private temporary file, never a truncated receipt. */
export async function publishPrivateReceipt(
  store: Store,
  name: string,
  bytes: string,
) {
  if (
    !/^[a-z0-9-]{1,80}\.json$/.test(name) ||
    Buffer.byteLength(bytes) > 16384 ||
    process.getuid === undefined
  )
    throw Error("OWNERSHIP_RECEIPT_INVALID");
  const temp = join(
    store.dir,
    ".receipt-" + randomBytes(16).toString("hex") + ".tmp",
  );
  const out = join(store.dir, name);
  await store.verify();
  const h = await open(temp, "wx", 0o600);
  const identity = await h.stat({ bigint: true });
  const verifyFile = async (path: string, links: bigint) => {
    await store.verify();
    const stat = await lstat(path, { bigint: true });
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.dev !== identity.dev ||
      stat.ino !== identity.ino ||
      stat.ino === 0n ||
      stat.nlink !== links ||
      stat.uid !== BigInt(process.getuid!()) ||
      (stat.mode & 0o077n) !== 0n ||
      (await realpath(path)) !== path
    )
      throw Error("OWNERSHIP_RECEIPT_CHANGED");
  };
  let linked = false;
  try {
    try {
      await h.writeFile(bytes, "utf8");
      await h.sync();
    } finally {
      await h.close();
    }
    await verifyFile(temp, 1n);
    await link(temp, out);
    linked = true;
    await verifyFile(out, 2n);
    const check = await open(
      out,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    try {
      const actual = await check.stat({ bigint: true });
      if (
        actual.dev !== identity.dev ||
        actual.ino !== identity.ino ||
        actual.size !== BigInt(Buffer.byteLength(bytes)) ||
        (await check.readFile("utf8")) !== bytes
      )
        throw Error("OWNERSHIP_RECEIPT_CHANGED");
    } finally {
      await check.close();
    }
    // Remove the temporary link before syncing the directory. Readers require one link.
  } finally {
    await verifyFile(temp, linked ? 2n : 1n);
    await unlink(temp);
    const d = await open(store.dir, "r");
    try {
      await d.sync();
    } finally {
      await d.close();
    }
    await store.verify();
  }
  await verifyFile(out, 1n);
}

/** Recognize the single private staging link left by an interrupted publication.
 * No unlink, permission change or trust in an arbitrary external hard link.
 */
export async function verifyPrivateReceiptLinks(
  store: Store,
  name: string,
  identity: {
    dev: bigint;
    ino: bigint;
    nlink: bigint;
    uid: bigint;
    mode: bigint;
  },
) {
  if (identity.nlink === 1n) return;
  if (identity.nlink !== 2n) throw Error("OWNERSHIP_RECEIPT_UNSAFE");
  await store.verify();
  let scanned = 0,
    matches = 0;
  for await (const entry of await opendir(store.dir)) {
    if (++scanned > 10000) throw Error("OWNERSHIP_RECEIPT_LIMIT");
    if (
      !/^\.receipt-[a-f0-9]{32}\.tmp$/.test(entry.name) ||
      !entry.isFile() ||
      entry.isSymbolicLink()
    )
      continue;
    const path = join(store.dir, entry.name);
    const stat = await lstat(path, { bigint: true });
    if (stat.dev === identity.dev && stat.ino === identity.ino) {
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        stat.nlink !== 2n ||
        stat.uid !== identity.uid ||
        stat.mode !== identity.mode ||
        (await realpath(path)) !== path
      )
        throw Error("OWNERSHIP_RECEIPT_UNSAFE");
      matches++;
    }
  }
  const final = await lstat(join(store.dir, name), { bigint: true });
  if (
    matches !== 1 ||
    final.dev !== identity.dev ||
    final.ino !== identity.ino ||
    final.nlink !== 2n
  )
    throw Error("OWNERSHIP_RECEIPT_UNSAFE");
  await store.verify();
}
