import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { join } from "node:path";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { localPath } from "./local-path.js";

export async function readBounded(
  path: string,
  maxBytes: number,
): Promise<Buffer> {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 0 ||
    maxBytes > 5 * 1024 * 1024
  )
    throw new Error("INVALID_BYTE_LIMIT");
  const before = await lstat(path, { bigint: true });
  if (!before.isFile() || before.isSymbolicLink())
    throw new Error("UNSAFE_FILE");
  if (before.size > BigInt(maxBytes)) throw new Error("BYTE_LIMIT");
  const file = await open(
    path,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0),
  );
  try {
    const initial = await file.stat({ bigint: true });
    // Windows path stat and handle stat may expose different device/file identifiers.
    // Compare handle identity with a second handle, not path stat on that platform.
    if (
      !initial.isFile() ||
      initial.size !== before.size ||
      (process.platform !== "win32" &&
        (initial.dev !== before.dev || initial.ino !== before.ino))
    ) {
      throw new Error("SOURCE_CHANGED");
    }
    if (initial.size > BigInt(maxBytes)) throw new Error("BYTE_LIMIT");
    const buffer = Buffer.alloc(Number(initial.size) + 1);
    if (buffer.length > maxBytes + 1) throw new Error("BYTE_LIMIT");
    let bytes = 0;
    while (bytes < buffer.length) {
      const next = await file.read(buffer, bytes, buffer.length - bytes, bytes);
      if (next.bytesRead === 0) break;
      bytes += next.bytesRead;
    }
    const after = await file.stat({ bigint: true });
    const current = await lstat(path, { bigint: true });
    if (
      !current.isFile() ||
      current.isSymbolicLink() ||
      (await realpath(path)) !== path
    ) {
      throw new Error("SOURCE_CHANGED");
    }
    const verification = await open(
      path,
      constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0),
    );
    try {
      const identity = await verification.stat({ bigint: true });
      if (
        !identity.isFile() ||
        identity.ino === 0n ||
        identity.dev !== after.dev ||
        identity.ino !== after.ino ||
        identity.size !== after.size ||
        identity.mtimeNs !== after.mtimeNs ||
        identity.ctimeNs !== after.ctimeNs
      ) {
        throw new Error("SOURCE_CHANGED");
      }
    } finally {
      await verification.close();
    }
    if (
      BigInt(bytes) !== initial.size ||
      initial.size !== after.size ||
      initial.mtimeNs !== after.mtimeNs ||
      initial.ctimeNs !== after.ctimeNs ||
      current.size !== after.size ||
      (process.platform !== "win32" &&
        (current.dev !== after.dev || current.ino !== after.ino))
    ) {
      throw new Error("SOURCE_CHANGED");
    }
    return buffer.subarray(0, bytes);
  } finally {
    await file.close();
  }
}

export async function readLocalJson(
  root: string,
  name: string,
  maxBytes = 1024 * 1024,
): Promise<{ value: unknown; bytes: Buffer }> {
  // M4 checkpoint artifacts include a run ID, invariant ID and phase.
  // Permit their exact reserved grammar without relaxing ordinary filenames.
  const checkpoint =
    /^m4-workspace-check-[a-f0-9]{32}-[a-z][a-z0-9_]{0,63}-(?:intent|observed)\.json$/.test(
      name,
    );
  if (!/^[a-zA-Z0-9_-]{1,80}\.json$/.test(name) && !checkpoint)
    throw new Error("INVALID_JSON_NAME");
  const selected = localPath(root);
  if (
    (await realpath(selected)) !== selected ||
    !(await lstat(selected)).isDirectory()
  )
    throw new Error("UNSAFE_ROOT");
  const path = join(selected, name);
  if ((await realpath(path)) !== path) throw new Error("UNSAFE_FILE");
  const bytes = await readBounded(path, maxBytes);
  if ((await realpath(selected)) !== selected)
    throw new Error("SOURCE_CHANGED");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  return { value: parseStrictJson(text), bytes };
}
