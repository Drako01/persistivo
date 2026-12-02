import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import {
  realpath,
  mkdtemp,
  writeFile,
  mkdir,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  packageManifestSha256,
  verifyInstalledPackage,
  readExactLocal,
} from "../tools/release/installed-integrity.mjs";
const hash = (b) => createHash("sha256").update(b).digest("hex");
const manifest = {
  name: "persistivo",
  publisher: "armotusitio",
  version: "0.1.0-dev",
  main: "./extension.cjs",
  license: "MIT",
};
const files = [
  ["package.json", JSON.stringify(manifest)],
  ["extension.cjs", "exports.activate=()=>{};"],
  ["dist/host.js", "export {};"],
];
const report = {
  artifactSha256: "a".repeat(64),
  version: manifest.version,
  packageManifestSha256: packageManifestSha256(manifest),
  files: files.map(([path, value]) => ({
    path: "extension/" + path,
    sha256: hash(value),
    bytes: Buffer.byteLength(value),
  })),
};
async function setup(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-installed-test-")),
  );
  try {
    await mkdir(join(root, "dist"));
    for (const [path, value] of files) await writeFile(join(root, path), value);
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test("installed package matches all exact bytes and permits only VS Code metadata rewrite", async () =>
  setup(async (root) => {
    await writeFile(
      join(root, "package.json"),
      JSON.stringify(
        { __metadata: { installedTimestamp: 1 }, ...manifest },
        null,
        2,
      ),
    );
    const r = await verifyInstalledPackage(root, report);
    assert.equal(r.verifiedFiles, 3);
    assert.equal(r.publicationAuthorized, false);
    assert.equal(
      packageManifestSha256(
        { ...manifest, __metadata: {} },
        { installed: true },
      ),
      report.packageManifestSha256,
    );
    assert.throws(() => packageManifestSha256({ ...manifest, __metadata: {} }));
  }));
for (const [path, contents] of [
  ["extension.cjs", "tampered"],
  ["package.json", JSON.stringify({ ...manifest, main: "evil.js" })],
  ["extra.js", "malicious"],
])
  test("installed package blocks drift or extra file " + path, async () =>
    setup(async (root) => {
      await writeFile(join(root, path), contents);
      await assert.rejects(verifyInstalledPackage(root, report));
    }),
  );
test("installed package rejects missing bytes and junction escape", async () =>
  setup(async (root) => {
    await rm(join(root, "dist"), { recursive: true });
    await assert.rejects(verifyInstalledPackage(root, report));
    await symlink(
      root,
      join(root, "dist"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await assert.rejects(verifyInstalledPackage(root, report));
  }));
test("bounded reader rejects oversize and manifest canonicalization rejects unsafe keys", async () =>
  setup(async (root) => {
    await assert.rejects(readExactLocal(join(root, "extension.cjs"), 1));
    assert.throws(() =>
      packageManifestSha256(JSON.parse('{"name":"persistivo","__proto__":{}}')),
    );
  }));
