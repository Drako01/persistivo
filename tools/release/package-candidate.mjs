import {
  createBuildInventory,
  compareCandidateBuild,
} from "./build-inventory.mjs";
// Explicit operator-supplied, trusted VSCE installation only. No download or publish.
import { spawnSync } from "node:child_process";
import { realpath, lstat, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectFile, createSbom } from "./inspect-vsix.mjs";
const [vsceJs, expectedVersion, ...rest] = process.argv.slice(2);
if (
  !vsceJs ||
  !expectedVersion ||
  rest.length ||
  !/^\d+\.\d+\.\d+$/.test(expectedVersion)
)
  throw Error(
    "Usage: node tools/release/package-candidate.mjs TRUSTED_VSCE_JS EXACT_VERSION",
  );
const exe = await realpath(resolve(vsceJs));
if (
  !(await lstat(exe)).isFile() ||
  (!/\.(?:js|cjs)$/.test(exe) && !/[\\/]vsce$/.test(exe))
)
  throw Error("VSCE_JS_REQUIRED");
const root = await realpath(fileURLToPath(new URL("../..", import.meta.url)));
const run = (args) =>
  spawnSync(process.execPath, [exe, ...args], {
    cwd: root,
    shell: false,
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 1024 * 1024,
  });
function reportFailure(stage, result) {
  const detail = [
    result.error?.message,
    result.signal,
    result.stdout,
    result.stderr,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(-16384);
  console.error(`${stage}: status=${result.status}\n${detail}`);
}
const version = run(["--version"]);
if (version.status !== 0 || version.stdout.trim() !== expectedVersion) {
  reportFailure("VSCE_VERSION_DIAGNOSTIC", version);
  throw Error("VSCE_VERSION_MISMATCH");
}
const buildBefore = await createBuildInventory(root);
const out = await mkdtemp(join(root, "dist", "persistivo-release-")),
  artifact = join(out, "persistivo.vsix");
const result = run([
  "package",
  "--no-dependencies",
  "--no-rewrite-relative-links",
  "--no-gitHubIssueLinking",
  "--no-gitLabIssueLinking",
  "--out",
  artifact,
]);
if (result.status !== 0) {
  reportFailure("VSIX_PACKAGE_DIAGNOSTIC", result);
  throw Error("VSIX_PACKAGE_FAILED");
}
const report = await inspectFile(artifact),
  buildAfter = await createBuildInventory(root);
if (JSON.stringify(buildBefore) !== JSON.stringify(buildAfter))
  throw Error("BUILD_CHANGED_DURING_PACKAGING");
const comparison = compareCandidateBuild(report, buildAfter);
await writeFile(
  join(out, "build-inventory.json"),
  JSON.stringify({ inventory: buildAfter, comparison }, null, 2) + "\n",
  { flag: "wx" },
);
await writeFile(
  join(out, "SHA256SUMS"),
  report.artifactSha256 + "  persistivo.vsix\n",
  { flag: "wx" },
);
await writeFile(
  join(out, "sbom.cdx.json"),
  JSON.stringify(createSbom(report), null, 2) + "\n",
  { flag: "wx" },
);
await writeFile(
  join(out, "inspection.json"),
  JSON.stringify({ ...report, vsceVersion: expectedVersion }, null, 2) + "\n",
  { flag: "wx" },
);
console.log(out);
console.log(
  "Candidate packaged and inspected; installation, signed provenance, runtime and publication NOT qualified.",
);
