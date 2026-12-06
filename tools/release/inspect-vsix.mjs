import { parseStrictJson } from "../../dist/packages/core/src/strict-json.js";
import {
  packageManifestSha256,
  readExactLocal,
} from "./installed-integrity.mjs";
import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const hash = (b) => createHash("sha256").update(b).digest("hex");
const limit = 20 * 1024 * 1024;
const required = [
  "[Content_Types].xml",
  "extension.vsixmanifest",
  "extension/package.json",
  "extension/extension.cjs",
  "extension/LICENSE",
  "extension/README.md",
  "extension/package.nls.json",
  "extension/package.nls.es.json",
  "extension/package.nls.pt-br.json",
  "extension/branding/assets/persistivo-icon-256.png",
  "extension/branding/assets/persistivo-activity-bar.svg",
  "extension/dist/packages/extension/src/host.js",
];
// The kit MCP server (1.1.0 and later). Optional here so earlier releases still inspect; the build
// inventory requires them in a new candidate.
const mcpServer = [
  "extension/dist/mcp.mjs",
  "extension/dist/mcp-tools.json",
  "extension/dist/mcp-licenses.txt",
];
const canonical = (name) =>
  ({
    "extension/readme.md": "extension/README.md",
    "extension/changelog.md": "extension/CHANGELOG.md",
    "extension/license.txt": "extension/LICENSE",
    "extension/license": "extension/LICENSE",
  })[name.toLowerCase()] ?? name;
const allowed = (name) =>
  required.includes(canonical(name)) ||
  mcpServer.includes(name) ||
  /^extension\/dist\/packages\/(?:adapters|core|cli|extension|ui)\/src\/[a-z0-9-]+\.js$/.test(
    name,
  ) ||
  /^extension\/(?:assets\/screenshots\/[a-z0-9-]+\.(?:png|jpg)|docs\/[A-Z_a-z0-9-]+\.md|branding\/(?:README|BRAND_GUIDELINES)\.md|branding\/assets\/persistivo-[a-z0-9-]+\.(?:png|svg)|branding\/assets\/control-center-concept\.svg|CHANGELOG\.md)$/.test(
    name,
  );
function check(ok) {
  if (!ok) throw Error("INVALID_VSIX");
}
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function inspectVsix(bytes) {
  check(Buffer.isBuffer(bytes) && bytes.length >= 22 && bytes.length <= limit);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (
      bytes.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + bytes.readUInt16LE(i + 20) === bytes.length
    ) {
      end = i;
      break;
    }
  check(
    end >= 0 &&
      bytes.readUInt16LE(end + 4) === 0 &&
      bytes.readUInt16LE(end + 6) === 0,
  );
  const count = bytes.readUInt16LE(end + 10),
    size = bytes.readUInt32LE(end + 12),
    offset = bytes.readUInt32LE(end + 16);
  check(
    count > 0 &&
      count <= 500 &&
      count === bytes.readUInt16LE(end + 8) &&
      offset + size === end,
  );
  const entries = new Map(),
    folded = new Set(),
    ranges = [];
  let pos = offset,
    total = 0;
  for (let i = 0; i < count; i++) {
    check(pos + 46 <= end && bytes.readUInt32LE(pos) === 0x02014b50);
    const flags = bytes.readUInt16LE(pos + 8),
      method = bytes.readUInt16LE(pos + 10),
      crc = bytes.readUInt32LE(pos + 16),
      compressed = bytes.readUInt32LE(pos + 20),
      uncompressed = bytes.readUInt32LE(pos + 24);
    const nameLen = bytes.readUInt16LE(pos + 28),
      extra = bytes.readUInt16LE(pos + 30),
      comment = bytes.readUInt16LE(pos + 32),
      disk = bytes.readUInt16LE(pos + 34),
      attrs = bytes.readUInt32LE(pos + 38),
      local = bytes.readUInt32LE(pos + 42);
    check(
      (flags & ~0x080e) === 0 &&
        (method === 0 || method === 8) &&
        disk === 0 &&
        nameLen > 0 &&
        nameLen <= 240 &&
        pos + 46 + nameLen + extra + comment <= end,
    );
    const rawName = bytes.subarray(pos + 46, pos + 46 + nameLen),
      name = rawName.toString("ascii");
    check(
      rawName.every((b) => b >= 32 && b <= 126) &&
        allowed(canonical(name)) &&
        !folded.has(canonical(name).toLowerCase()) &&
        ((attrs >>> 16) & 0xf000) !== 0xa000,
    );
    check(
      local + 30 <= offset &&
        bytes.readUInt32LE(local) === 0x04034b50 &&
        bytes.readUInt16LE(local + 6) === flags &&
        bytes.readUInt16LE(local + 8) === method,
    );
    const ln = bytes.readUInt16LE(local + 26),
      le = bytes.readUInt16LE(local + 28),
      start = local + 30 + ln + le,
      stop = start + compressed;
    check(
      ln === nameLen &&
        stop <= offset &&
        bytes.subarray(local + 30, local + 30 + ln).equals(rawName),
    );
    if (!(flags & 8))
      check(
        bytes.readUInt32LE(local + 14) === crc &&
          bytes.readUInt32LE(local + 18) === compressed &&
          bytes.readUInt32LE(local + 22) === uncompressed,
      );
    let recordEnd = stop;
    if (flags & 8) {
      if (stop + 4 <= offset && bytes.readUInt32LE(stop) === 0x08074b50)
        recordEnd += 4;
      check(
        recordEnd + 12 <= offset &&
          bytes.readUInt32LE(recordEnd) === crc &&
          bytes.readUInt32LE(recordEnd + 4) === compressed &&
          bytes.readUInt32LE(recordEnd + 8) === uncompressed,
      );
      recordEnd += 12;
    }
    check(total + uncompressed <= limit && uncompressed <= 5 * 1024 * 1024);
    const payload =
      method === 0
        ? bytes.subarray(start, stop)
        : inflateRawSync(bytes.subarray(start, stop), {
            maxOutputLength: Math.max(1, uncompressed),
          });
    check(payload.length === uncompressed && crc32(payload) === crc);
    total += payload.length;
    folded.add(canonical(name).toLowerCase());
    entries.set(canonical(name), {
      path: name,
      sha256: hash(payload),
      bytes: payload.length,
      payload,
    });
    ranges.push([local, recordEnd]);
    pos += 46 + nameLen + extra + comment;
  }
  check(pos === end && required.every((n) => entries.has(n)));
  ranges.sort((a, b) => a[0] - b[0]);
  check(
    ranges[0][0] === 0 &&
      ranges.at(-1)[1] === offset &&
      ranges.every((r, i) => i === 0 || ranges[i - 1][1] === r[0]),
  );
  const manifest = parseStrictJson(
    new TextDecoder("utf-8", { fatal: true }).decode(
      entries.get("extension/package.json").payload,
    ),
  );
  check(manifest && typeof manifest === "object" && !Array.isArray(manifest));
  check(
    manifest.name === "persistivo" &&
      manifest.publisher === "armotusitio" &&
      typeof manifest.version === "string" &&
      /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(manifest.version) &&
      manifest.main === "./extension.cjs" &&
      manifest.license === "MIT" &&
      Object.keys(manifest.dependencies ?? {}).length === 0,
  );
  const inventory = [...entries]
    .map(([, v]) => ({ path: v.path, sha256: v.sha256, bytes: v.bytes }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return {
    kind: "persistivo-vsix-inspection",
    artifactSha256: hash(bytes),
    version: manifest.version,
    packageManifestSha256: packageManifestSha256(manifest),
    files: inventory,
    bytes: bytes.length,
    unpackedBytes: total,
    publicationAuthorized: false,
    release: "INCONCLUSIVE",
  };
}
export function createSbom(report) {
  const ref = "pkg:generic/armotusitio/persistivo@" + report.version;
  return {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    version: 1,
    metadata: {
      component: {
        type: "application",
        "bom-ref": ref,
        name: "persistivo",
        group: "armotusitio",
        version: report.version,
        hashes: [{ alg: "SHA-256", content: report.artifactSha256 }],
        licenses: [{ license: { id: "MIT" } }],
      },
    },
    components: report.files.map((f, i) => ({
      type: "file",
      "bom-ref": "file-" + i,
      name: f.path,
      hashes: [{ alg: "SHA-256", content: f.sha256 }],
    })),
    dependencies: [{ ref, dependsOn: [] }],
    properties: [
      {
        name: "persistivo:scope",
        value:
          "packaged file inventory only; build toolchain SBOM and signed provenance not verified",
      },
    ],
  };
}
export async function inspectFile(path) {
  return inspectVsix(await readExactLocal(path, limit));
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [path, ...extra] = process.argv.slice(2);
  if (!path || extra.length)
    throw Error("Usage: node tools/release/inspect-vsix.mjs FILE");
  const report = await inspectFile(path);
  console.log(JSON.stringify({ report, sbom: createSbom(report) }, null, 2));
}
