import { createHash } from "node:crypto";
import { lstat, realpath, opendir } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  readExactLocal,
  packageManifestSha256,
} from "./installed-integrity.mjs";
import { parseStrictJson } from "../../dist/packages/core/src/strict-json.js";
const hash = (b) => createHash("sha256").update(b).digest("hex");
const fixed = [
  "extension.cjs",
  "README.md",
  "LICENSE",
  "CHANGELOG.md",
  "package.json",
  "package.nls.json",
  "package.nls.es.json",
  "package.nls.pt-br.json",
  "branding/README.md",
  "branding/BRAND_GUIDELINES.md",
  "dist/mcp.mjs",
  "dist/mcp-tools.json",
  "dist/mcp-licenses.txt",
];
const aliases = {
  "extension/readme.md": "README.md",
  "extension/changelog.md": "CHANGELOG.md",
  "extension/license.txt": "LICENSE",
  "extension/license": "LICENSE",
};
const fail = () => {
  throw Error("CANDIDATE_BUILD_INVENTORY_MISMATCH");
};
export async function createBuildInventory(root) {
  const selected = resolve(root),
    before = await lstat(selected, { bigint: true });
  if (
    !before.isDirectory() ||
    before.isSymbolicLink() ||
    (await realpath(selected)) !== selected
  )
    fail();
  const paths = new Set(fixed),
    folded = new Set(fixed.map((p) => p.toLowerCase()));
  let scanned = 0;
  const add = (p) => {
    if (paths.size >= 500 || folded.has(p.toLowerCase())) fail();
    paths.add(p);
    folded.add(p.toLowerCase());
  };
  const scan = async (dir, predicate, recursive = false) => {
    const absolute = join(selected, dir);
    if ((await realpath(absolute)) !== absolute) fail();
    for await (const e of await opendir(absolute)) {
      if (++scanned > 1000 || e.isSymbolicLink()) fail();
      const p = dir + "/" + e.name;
      if (e.isDirectory()) {
        if (recursive) await scan(p, predicate, true);
        continue;
      }
      if (!e.isFile()) fail();
      if (predicate(p)) add(p);
    }
  };
  await scan("docs", (p) => /\.md$/.test(p));
  await scan("branding/assets", (p) => /\.(png|svg)$/.test(p));
  await scan("assets/screenshots", (p) =>
    /^[a-z0-9-]+\.(?:png|jpg)$/.test(p.split("/").at(-1)),
  );
  await scan("dist/packages", (p) => /\.js$/.test(p), true);
  const files = [];
  let total = 0;
  for (const path of [...paths].sort()) {
    const bytes = await readExactLocal(join(selected, path), 5 * 1024 * 1024);
    total += bytes.length;
    if (total > 20 * 1024 * 1024) fail();
    files.push({ path, bytes: bytes.length, sha256: hash(bytes) });
  }
  const manifest = parseStrictJson(
    new TextDecoder("utf-8", { fatal: true }).decode(
      await readExactLocal(join(selected, "package.json"), 262144),
    ),
  );
  const lockfileSha256 = hash(
    await readExactLocal(join(selected, "pnpm-lock.yaml"), 1024 * 1024),
  );
  const after = await lstat(selected, { bigint: true });
  if (
    before.dev !== after.dev ||
    before.ino !== after.ino ||
    (await realpath(selected)) !== selected
  )
    fail();
  return {
    kind: "build-file-inventory",
    files,
    totalBytes: total,
    lockfileSha256,
    packageManifestSha256: packageManifestSha256(manifest),
    inventorySha256: hash(JSON.stringify(files)),
    scope: "local unsigned build bytes; no source revision authenticity",
  };
}
export function compareCandidateBuild(report, inventory) {
  if (report.packageManifestSha256 !== inventory.packageManifestSha256) fail();
  const expected = new Map(inventory.files.map((f) => [f.path, f])),
    seen = new Set();
  for (const f of report.files) {
    if (!f.path.startsWith("extension/")) continue;
    const name = aliases[f.path.toLowerCase()] ?? f.path.slice(10),
      source = expected.get(name);
    if (!source || seen.has(name)) fail();
    if (
      name !== "package.json" &&
      (f.sha256 !== source.sha256 || f.bytes !== source.bytes)
    )
      fail();
    seen.add(name);
  }
  if (seen.size !== expected.size) fail();
  return {
    kind: "candidate-build-comparison",
    artifactSha256: report.artifactSha256,
    inventorySha256: inventory.inventorySha256,
    lockfileSha256: inventory.lockfileSha256,
    matchedFiles: seen.size,
    manifestMatched: true,
    release: "INCONCLUSIVE",
    publicationAuthorized: false,
    provenance: "local-unsigned",
  };
}
