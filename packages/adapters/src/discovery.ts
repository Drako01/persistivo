import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { inspectPostgres } from "../../core/src/lexical.js";
import { summarizeGrammar } from "../../core/src/postgres-grammar.js";
import { staticRisks } from "../../core/src/risk-rules.js";
import { summarizeAnalysis } from "../../core/src/analysis-summary.js";
import { declaredPostgres, limits, orderMigrations } from "../../core/src/migrations.js";

async function readBounded(path: string, maxBytes: number): Promise<Buffer> {
  const before = await lstat(path, { bigint: true });
  if (!before.isFile() || before.isSymbolicLink()) throw new Error("UNSAFE_FILE");
  if (before.size > BigInt(maxBytes)) throw new Error("BYTE_LIMIT");
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const initial = await file.stat({ bigint: true });
    // Windows path stat and handle stat may expose different device/file identifiers.
    // Compare handle identity with a second handle, not path stat on that platform.
    if (
      !initial.isFile() ||
      initial.size !== before.size ||
      (process.platform !== "win32" && (initial.dev !== before.dev || initial.ino !== before.ino))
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
    if (!current.isFile() || current.isSymbolicLink() || (await realpath(path)) !== path) {
      throw new Error("SOURCE_CHANGED");
    }
    const verification = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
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
      (process.platform !== "win32" && (current.dev !== after.dev || current.ino !== after.ino))
    ) {
      throw new Error("SOURCE_CHANGED");
    }
    return buffer.subarray(0, bytes);
  } finally {
    await file.close();
  }
}

// CLI caller explicitly selects the local project and a direct child directory.
// No recursive search, symlink traversal, source database, shell or network.
export async function discover(root: string, directory: string, version: string) {
  const engine = declaredPostgres(version);
  if (!/^[a-zA-Z0-9_-]+$/.test(directory)) throw new Error("INVALID_DIRECTORY");
  const selected = resolve(root);
  if (await realpath(selected) !== selected) throw new Error("UNSAFE_ROOT");
  const folder = join(selected, directory);
  const stat = await lstat(folder);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (await realpath(folder)) !== folder) {
    throw new Error("UNSAFE_DIRECTORY");
  }
  const names: string[] = [];
  let entries = 0;
  const dir = await opendir(folder);
  for await (const entry of dir) {
    if (++entries > limits.entries) throw new Error("ENTRY_LIMIT");
    if (!/\.sql$/i.test(entry.name)) continue;
    if (!entry.isFile() || entry.isSymbolicLink()) throw new Error("UNSAFE_FILE");
    names.push(entry.name);
    if (names.length > limits.files) throw new Error("FILE_LIMIT");
  }
  const order = orderMigrations(names);
  let totalBytes = 0;
  const migrations = [];
  for (const item of order.files) {
    if ((await realpath(folder)) !== folder) throw new Error("SOURCE_CHANGED");
    const path = join(folder, item.name);
    if ((await realpath(path)) !== path) throw new Error("UNSAFE_FILE");
    const buffer = await readBounded(path, limits.bytes - totalBytes);
    totalBytes += buffer.length;
    if ((await realpath(folder)) !== folder) throw new Error("SOURCE_CHANGED");
    const sql = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer);
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    const grammar = summarizeGrammar(sql);
    migrations.push({
      ...item,
      relativePath: directory + "/" + item.name,
      sha256,
      bytes: buffer.length,
      inspection: inspectPostgres(sql),
      grammar,
      findings: staticRisks(grammar, sha256),
    });
  }
  return {
    schemaVersion: 1,
    mode: "offline" as const,
    engine,
    totalBytes,
    duplicates: order.duplicates,
    gaps: order.gaps,
    migrations,
    analysis: summarizeAnalysis(migrations),
    limitations: ["PARTIAL_GRAMMAR", "DECLARED_VERSION", "NO_DATABASE_ACCESS", "NO_EXECUTION"],
  };
}
