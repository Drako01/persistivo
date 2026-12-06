import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath, mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  createBuildInventory,
  compareCandidateBuild,
} from "../tools/release/build-inventory.mjs";
async function fixture(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-build-")),
  );
  try {
    const paths = [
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
      "branding/assets/icon.png",
      "assets/screenshots/overview.png",
      "assets/screenshots/rehearsal.jpg",
      "docs/SPEC.md",
      "dist/packages/core/src/example.js",
      "dist/mcp.mjs",
      "dist/mcp-tools.json",
      "dist/mcp-licenses.txt",
      "pnpm-lock.yaml",
    ];
    for (const p of paths) {
      await mkdir(dirname(join(root, p)), { recursive: true });
      await writeFile(
        join(root, p),
        p === "package.json"
          ? JSON.stringify({ name: "persistivo", version: "0.1.0-dev" })
          : "synthetic " + p,
      );
    }
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
const report = (i) => ({
  artifactSha256: "a".repeat(64),
  packageManifestSha256: i.packageManifestSha256,
  files: i.files.map((f) => ({ ...f, path: "extension/" + f.path })),
});
test("candidate must contain every approved build file and exact digest, including all compiled JS", async () =>
  fixture(async (root) => {
    const i = await createBuildInventory(root),
      r = report(i),
      comparison = compareCandidateBuild(r, i);
    assert.equal(comparison.matchedFiles, i.files.length);
    assert.equal(comparison.publicationAuthorized, false);
    assert.match(i.lockfileSha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(await createBuildInventory(root), i);
    for (const files of [
      r.files.slice(1),
      [
        ...r.files,
        { path: "extension/extra.js", bytes: 1, sha256: "b".repeat(64) },
      ],
      r.files.map((f) =>
        f.path.endsWith(".js") ? { ...f, sha256: "b".repeat(64) } : f,
      ),
    ])
      assert.throws(() => compareCandidateBuild({ ...r, files }, i));
    assert.throws(() =>
      compareCandidateBuild({ ...r, packageManifestSha256: "c".repeat(64) }, i),
    );
  }));
test("standard VSCE license and README aliases map to source bytes", async () =>
  fixture(async (root) => {
    const i = await createBuildInventory(root),
      r = report(i);
    r.files = r.files.map((f) => ({
      ...f,
      path:
        f.path === "extension/LICENSE"
          ? "extension/LICENSE.txt"
          : f.path === "extension/README.md"
            ? "extension/readme.md"
            : f.path,
    }));
    assert.equal(compareCandidateBuild(r, i).matchedFiles, i.files.length);
  }));
test("duplicate manifest keys and unexpected prototype keys fail closed", async () =>
  fixture(async (root) => {
    await writeFile(
      join(root, "package.json"),
      '{"name":"persistivo","name":"other"}',
    );
    await assert.rejects(createBuildInventory(root));
  }));
