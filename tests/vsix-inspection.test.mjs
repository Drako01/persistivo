import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectVsix, createSbom } from "../tools/release/inspect-vsix.mjs";
import { zip, fixture, files, manifest } from "./vsix-fixture.mjs";
test("VSIX inspection inventories exact bytes without granting publication or release", () => {
  const r = inspectVsix(zip(fixture()));
  assert.equal(r.files.length, files.length);
  assert.equal(r.release, "INCONCLUSIVE");
  assert.equal(r.publicationAuthorized, false);
  const sbom = createSbom(r);
  assert.equal(sbom.bomFormat, "CycloneDX");
  assert.equal(sbom.components.length, files.length);
  assert.equal(sbom.metadata.component.hashes[0].content, r.artifactSha256);
});
for (const name of [
  "extension/.env",
  "extension/fixtures/secret.sql",
  "extension/../evil",
  "extension/node_modules/x/index.js",
  "extension/dist/packages/core/src/malicious.ts",
  "extension/dist/mcp-extra.mjs",
])
  test("VSIX denies unexpected entry " + name, () =>
    assert.throws(() => inspectVsix(zip([...fixture(), [name, "secret"]]))),
  );
test("VSIX rejects duplicate/missing entries, CRC mutation, dependencies and foreign publisher", () => {
  assert.throws(() => inspectVsix(zip([...fixture(), fixture()[0]])));
  assert.throws(() => inspectVsix(zip(fixture().slice(1))));
  const b = zip(fixture());
  b[30 + files[0].length] ^= 1;
  assert.throws(() => inspectVsix(b));
  for (const patch of [
    { publisher: "other" },
    { dependencies: { evil: "1.0.0" } },
  ]) {
    const bytes = zip(
      fixture().map(([n, v]) => [
        n,
        n.endsWith("/package.json")
          ? JSON.stringify({ ...manifest, ...patch })
          : v,
      ]),
    );
    assert.throws(() => inspectVsix(bytes), {
      name: "Error",
      message: "INVALID_VSIX",
    });
  }
});
test("VSIX accepts the kit MCP server files by exact name only", () => {
  const server = [
    "extension/dist/mcp.mjs",
    "extension/dist/mcp-tools.json",
    "extension/dist/mcp-licenses.txt",
  ];
  const r = inspectVsix(zip([...fixture(), ...server.map((n) => [n, "x"])]));
  assert.equal(r.files.length, files.length + server.length);
});
