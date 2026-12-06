import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zip, fixture, manifest } from "./vsix-fixture.mjs";
import { inspectVsix, createSbom } from "../tools/release/inspect-vsix.mjs";
import { compareCandidateBuild } from "../tools/release/build-inventory.mjs";
import { verifyRelease } from "../tools/release/verify-release.mjs";

test("release verification binds VSIX bytes, both tested editors and source revision", async () => {
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-release-test-")),
  );
  try {
    const version = "0.1.0",
      sourceSha = "a".repeat(40);
    const bytes = zip(
      fixture().map(([name, bytes]) => [
        name,
        name === "extension/package.json"
          ? JSON.stringify({
              ...manifest,
              version,
              private: false,
              preview: false,
            })
          : bytes,
      ]),
    );
    const inspection = inspectVsix(bytes);
    const installations = ["1.147.0", "1.149.0"].map((editor) => ({
      artifactSha256: inspection.artifactSha256,
      hostSmoke: "PASS",
      lifecycle: {
        cleanInstall: "PASS",
        uninstall: "PASS",
        workspacePreserved: true,
      },
      manifestMatched: true,
      verifiedFiles: inspection.files.filter((f) =>
        f.path.startsWith("extension/"),
      ).length,
      qualification: { editor, runtime: "PASS" },
    }));
    const receipt = {
      schemaVersion: 1,
      version,
      sourceSha,
      artifactSha256: inspection.artifactSha256,
      installed: installations[0],
      installations,
    };
    const checksum = `${inspection.artifactSha256}  persistivo-${version}.vsix\n`;
    await writeFile(join(directory, `persistivo-${version}.vsix`), bytes);
    await writeFile(join(directory, "SHA256SUMS"), checksum);
    const entries = inspection.files
      .filter((f) => f.path.startsWith("extension/"))
      .map((f) => ({
        path: f.path.slice(10),
        bytes: f.bytes,
        sha256: f.sha256,
      }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const inventory = {
      kind: "build-file-inventory",
      files: entries,
      totalBytes: entries.reduce((sum, f) => sum + f.bytes, 0),
      lockfileSha256: "c".repeat(64),
      packageManifestSha256: inspection.packageManifestSha256,
      inventorySha256: createHash("sha256")
        .update(JSON.stringify(entries))
        .digest("hex"),
      scope: "local unsigned build bytes; no source revision authenticity",
    };
    const documents = {
      "inspection.json": { ...inspection, vsceVersion: "4.1.1" },
      "sbom.cdx.json": createSbom(inspection),
      "build-inventory.json": {
        inventory,
        comparison: compareCandidateBuild(inspection, inventory),
      },
    };
    for (const [name, document] of Object.entries(documents))
      await writeFile(join(directory, name), JSON.stringify(document));
    const save = (receipt) =>
      writeFile(join(directory, "qualification.json"), JSON.stringify(receipt));
    await save(receipt);
    assert.equal(
      (await verifyRelease(directory, version, sourceSha)).sha256,
      inspection.artifactSha256,
    );
    for (const mutate of [
      (r) => (r.sourceSha = "b".repeat(40)),
      (r) => (r.installed.hostSmoke = "FAIL"),
      (r) => r.installations.pop(),
      (r) => (r.installations[1].qualification.runtime = "FAIL"),
      (r) => (r.installations[1].manifestMatched = false),
      (r) => (r.installations[1].verifiedFiles = 0),
      (r) => (r.installations[1].lifecycle.uninstall = "FAIL"),
      (r) => (r.installations[1].lifecycle.workspacePreserved = false),
    ]) {
      const copy = structuredClone(receipt);
      mutate(copy);
      await save(copy);
      await assert.rejects(
        verifyRelease(directory, version, sourceSha),
        /RELEASE_ARTIFACT_MISMATCH/,
      );
    }
    await save(receipt);
    for (const [name, document] of Object.entries(documents)) {
      await writeFile(join(directory, name), "{}");
      await assert.rejects(verifyRelease(directory, version, sourceSha));
      await writeFile(join(directory, name), JSON.stringify(document));
    }
    await writeFile(
      join(directory, "SHA256SUMS"),
      "0".repeat(64) + "  persistivo-0.1.0.vsix\n",
    );
    await assert.rejects(
      verifyRelease(directory, version, sourceSha),
      /RELEASE_ARTIFACT_MISMATCH/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("publication of 1.0 requires both installed upgrade receipts bound to the accepted prior VSIX", async () => {
  const { requireV1PublicationUpgrade } = await import(
    "../tools/release/verify-release.mjs"
  );
  const prior = "a".repeat(64);
  assert.throws(() =>
    requireV1PublicationUpgrade({ upgradeStatus: "NOT_RUN" }, "1.0.0", prior),
  );
  const evidence = {
    upgradeStatus: "PASS",
    upgrades: [
      { lifecycle: { upgrade: { fromSha256: prior } } },
      { lifecycle: { upgrade: { fromSha256: prior } } },
    ],
  };
  assert.doesNotThrow(() =>
    requireV1PublicationUpgrade(evidence, "1.0.0", prior),
  );
  assert.throws(() =>
    requireV1PublicationUpgrade(evidence, "1.0.0", "b".repeat(64)),
  );
  assert.doesNotThrow(() =>
    requireV1PublicationUpgrade({}, "0.5.0", undefined),
  );
});
