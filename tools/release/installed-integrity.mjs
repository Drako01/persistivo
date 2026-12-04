import { parseStrictJson } from "../../dist/packages/core/src/strict-json.js";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
function fail() {
  throw Error("INSTALLED_PACKAGE_MISMATCH");
}
function canonical(value, depth = 0) {
  if (depth > 32) fail();
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  )
    return value;
  if (Array.isArray(value)) return value.map((v) => canonical(v, depth + 1));
  if (
    !value ||
    typeof value !== "object" ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    fail();
  const out = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    if (["__proto__", "prototype", "constructor"].includes(key)) fail();
    out[key] = canonical(value[key], depth + 1);
  }
  return out;
}
export function packageManifestSha256(value, { installed = false } = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail();
  if (Object.hasOwn(value, "__metadata") && !installed) fail();
  const copy = { ...value };
  if (installed) delete copy.__metadata;
  return hash(JSON.stringify(canonical(copy)));
}
export async function readExactLocal(path, limit) {
  const absolute = resolve(path),
    before = await lstat(absolute, { bigint: true });
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.size > BigInt(limit) ||
    (await realpath(absolute)) !== absolute
  )
    fail();
  const h = await open(
    absolute,
    constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW),
  );
  try {
    const initial = await h.stat({ bigint: true });
    if (
      !initial.isFile() ||
      initial.size !== before.size ||
      (process.platform !== "win32" &&
        (initial.dev !== before.dev || initial.ino !== before.ino ||
          initial.mtimeNs !== before.mtimeNs || initial.ctimeNs !== before.ctimeNs))
    ) fail();
    const data = Buffer.alloc(Number(initial.size) + 1);
    let offset = 0;
    while (offset < data.length) {
      const r = await h.read(data, offset, data.length - offset, offset);
      if (!r.bytesRead) break;
      offset += r.bytesRead;
    }
    const after = await h.stat({ bigint: true }),
      current = await lstat(absolute, { bigint: true });
    if (
      BigInt(offset) !== initial.size ||
      after.size !== initial.size ||
      after.ino !== initial.ino ||
      after.dev !== initial.dev ||
      after.mtimeNs !== initial.mtimeNs ||
      after.ctimeNs !== initial.ctimeNs ||
      current.size !== after.size ||
      !current.isFile() ||
      (await realpath(absolute)) !== absolute ||
      current.isSymbolicLink()
    )
      fail();
    if (
      process.platform !== "win32" &&
      (current.ino !== after.ino || current.dev !== after.dev)
    )
      fail();
    const reopened = await open(
      absolute,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    try {
      const identity = await reopened.stat({ bigint: true });
      if (
        !identity.isFile() ||
        identity.ino === 0n ||
        identity.dev !== after.dev ||
        identity.ino !== after.ino ||
        identity.size !== after.size ||
        identity.mtimeNs !== after.mtimeNs ||
        identity.ctimeNs !== after.ctimeNs ||
        (await realpath(absolute)) !== absolute
      ) fail();
    } finally {
      await reopened.close();
    }
    return data.subarray(0, offset);
  } finally {
    await h.close();
  }
}
export async function verifyInstalledPackage(root, report) {
  const selected = resolve(root),
    stat = await lstat(selected, { bigint: true });
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (await realpath(selected)) !== selected ||
    !Array.isArray(report.files) ||
    report.files.length > 500
  )
    fail();
  const expected = new Map();
  for (const f of report.files) {
    if (!f.path.startsWith("extension/")) continue;
    const path = f.path.slice(10);
    if (
      !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(path) ||
      path.split("/").some((p) => p === "." || p === "..") ||
      expected.has(path) ||
      !/^[a-f0-9]{64}$/.test(f.sha256) ||
      !Number.isSafeInteger(f.bytes) ||
      f.bytes < 0 ||
      f.bytes > 5 * 1024 * 1024
    )
      fail();
    expected.set(path, f);
  }
  if (!expected.has("package.json") || !expected.has("extension.cjs")) fail();
  const seen = new Set();
  let scanned = 0,
    total = 0;
  async function walk(dir, prefix = "") {
    if ((await realpath(dir)) !== dir) fail();
    for await (const item of await opendir(dir)) {
      if (++scanned > 1000 || item.isSymbolicLink()) fail();
      const rel = prefix + item.name,
        path = join(dir, item.name);
      if (item.isDirectory()) {
        if (![...expected.keys()].some((k) => k.startsWith(rel + "/"))) fail();
        await walk(path, rel + "/");
        continue;
      }
      if (!item.isFile()) fail();
      const f = expected.get(rel);
      // VS Code may preserve the OPC manifest under a dotfile; its bytes must match.
      if (!f && rel === ".vsixmanifest") {
        const m = report.files.find((x) => x.path === "extension.vsixmanifest");
        if (!m || hash(await readExactLocal(path, 65536)) !== m.sha256) fail();
        continue;
      }
      if (!f || seen.has(rel)) fail();
      seen.add(rel);
      const bytes = await readExactLocal(
        path,
        rel === "package.json" ? 262144 : f.bytes,
      );
      total += bytes.length;
      if (total > 21 * 1024 * 1024) fail();
      if (rel === "package.json") {
        const manifest = parseStrictJson(
          new TextDecoder("utf-8", { fatal: true }).decode(bytes),
        );
        if (
          packageManifestSha256(manifest, { installed: true }) !==
          report.packageManifestSha256
        )
          fail();
      } else if (bytes.length !== f.bytes || hash(bytes) !== f.sha256) fail();
    }
  }
  await walk(selected);
  const after = await lstat(selected, { bigint: true });
  if (
    seen.size !== expected.size ||
    after.dev !== stat.dev ||
    after.ino !== stat.ino ||
    (await realpath(selected)) !== selected
  )
    fail();
  return {
    kind: "installed-vsix-integrity",
    artifactSha256: report.artifactSha256,
    version: report.version,
    verifiedFiles: seen.size,
    manifestMatched: true,
    release: "INCONCLUSIVE",
    publicationAuthorized: false,
  };
}
