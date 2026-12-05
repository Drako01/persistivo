import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { readBounded } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { sqlPath } from "../../core/src/framework-manifest.js";

export function parsePrismaMigrationProvider(text: string) {
  // Only the generated lock-file contract; no general TOML interpolation or parsing.
  if (text.length > 8192 || text.includes("\0"))
    throw Error("PRISMA_LOCK_INVALID");
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  const match =
    lines.length === 1
      ? /^provider\s*=\s*(?:"(postgresql|mysql|sqlite|sqlserver|mongodb|cockroachdb)"|'(postgresql|mysql|sqlite|sqlserver|mongodb|cockroachdb)')$/.exec(
          lines[0]!,
        )
      : null;
  if (!match) throw Error("PRISMA_LOCK_INVALID");
  return (match[1] ?? match[2])!;
}

/** Derive the lock from the migration root, never from an imported arbitrary path. */
export function prismaMigrationRoot(entries: readonly { up: string }[]) {
  const roots = new Set(
    entries.map((entry) => sqlPath(entry.up).split("/").slice(0, -2).join("/")),
  );
  if (roots.size !== 1) throw Error("PRISMA_LOCK_AMBIGUOUS_ROOT");
  return [...roots][0]!;
}

export async function readPrismaLock(
  root: string,
  directory: string,
  family: string,
) {
  if (directory) sqlPath(directory + "/probe.sql");
  const dir = join(root, directory);
  if ((await realpath(dir)) !== dir || !(await lstat(dir)).isDirectory())
    throw Error("PRISMA_LOCK_INVALID");
  const path = join(dir, "migration_lock.toml");
  const info = await lstat(path).catch((error: unknown) => {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    )
      return null;
    throw error;
  });
  if (info === null) return null;
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    (await realpath(path)) !== path
  )
    throw Error("PRISMA_LOCK_INVALID");
  const bytes = await readBounded(path, 8192);
  const provider = parsePrismaMigrationProvider(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
  if (provider !== (family === "mariadb" ? "mysql" : family))
    throw Error("PRISMA_PROVIDER_MISMATCH");
  return { provider, sha256: hash(bytes) };
}
