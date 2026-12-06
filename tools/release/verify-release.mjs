import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { parseStrictJson } from "../../dist/packages/core/src/strict-json.js";
import { readExactLocal } from "./installed-integrity.mjs";
import { compareCandidateBuild } from "./build-inventory.mjs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectFile, createSbom } from "./inspect-vsix.mjs";
import { isUpgrade } from "./semver.mjs";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const digest = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const fail = () => { throw Error("RELEASE_ARTIFACT_MISMATCH"); };
const readText = async (path, limit) =>
  new TextDecoder("utf-8", { fatal: true }).decode(await readExactLocal(path, limit));
const readJson = async (directory, name) =>
  parseStrictJson(await readText(join(directory, name), 1024 * 1024));

export function verifyV1InstalledScope(qualification, version) {
  if (Number(version.split(".")[0]) < 1) return true;
  const v1 = qualification?.v1;
  return v1?.offlineEngineProfiles === 6 &&
    ["frameworkPhases", "nativeExchange", "m9Plans", "enterprise", "mcpContract",
      "syntheticDemos", "selectedProjects", "policyPublication",
      "nativeRevisionPhases", "m9CatalogDrift", "enterpriseDependencyObservations"]
      .every(key => v1[key] === "PASS");
}

export function requireV1PublicationUpgrade(evidence, version, priorSha256) {
  if (version !== "1.0.0") return;
  if (!digest(priorSha256) || evidence?.upgradeStatus !== "PASS" || !Array.isArray(evidence.upgrades) || evidence.upgrades.length !== 2 ||
      !evidence.upgrades.every(result=>result.lifecycle?.upgrade?.fromSha256===priorSha256)) fail();
}

export async function verifyRelease(directory, version, sourceSha, options = {}) {
  if (
    !/^\d+\.\d+\.\d+$/.test(version ?? "") ||
    !/^[a-f0-9]{40}$/.test(sourceSha ?? "")
  )
    throw Error("INVALID_RELEASE_BINDING");
  const file = `persistivo-${version}.vsix`,
    report = await inspectFile(join(directory, file));
  const checksum = await readText(join(directory, "SHA256SUMS"), 512);
  const evidence = await readJson(directory, "qualification.json");
  const inspection = await readJson(directory, "inspection.json");
  const sbom = await readJson(directory, "sbom.cdx.json");
  const build = await readJson(directory, "build-inventory.json");
  const inventory = build?.inventory;
  if (
    !isDeepStrictEqual(inspection, { ...report, vsceVersion: "4.1.1" }) ||
    !isDeepStrictEqual(sbom, createSbom(report)) ||
    inventory?.kind !== "build-file-inventory" ||
    !Array.isArray(inventory.files) ||
    inventory.files.length < 1 ||
    inventory.files.length > 500 ||
    !digest(inventory.lockfileSha256) ||
    !digest(inventory.packageManifestSha256) ||
    inventory.scope !== "local unsigned build bytes; no source revision authenticity"
  ) fail();
  let total = 0;
  const seen = new Set();
  let previous = "";
  for (const entry of inventory.files) {
    if (
      !entry ||
      typeof entry.path !== "string" ||
      !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(entry.path) ||
      entry.path.split("/").some((p) => p === "." || p === "..") ||
      entry.path <= previous ||
      seen.has(entry.path.toLowerCase()) ||
      !digest(entry.sha256) ||
      !Number.isSafeInteger(entry.bytes) ||
      entry.bytes < 0 ||
      entry.bytes > 5 * 1024 * 1024
    ) fail();
    previous = entry.path;
    seen.add(entry.path.toLowerCase());
    total += entry.bytes;
  }
  if (
    total > 20 * 1024 * 1024 ||
    total !== inventory.totalBytes ||
    hash(JSON.stringify(inventory.files)) !== inventory.inventorySha256 ||
    !isDeepStrictEqual(build.comparison, compareCandidateBuild(report, inventory))
  ) fail();
  const verifiedFiles = report.files.filter((f) => f.path.startsWith("extension/")).length;
  if (
    report.version !== version ||
    checksum !== `${report.artifactSha256}  ${file}\n` ||
    evidence.schemaVersion !== 1 ||
    evidence.sourceSha !== sourceSha ||
    evidence.version !== version ||
    evidence.artifactSha256 !== report.artifactSha256 ||
    evidence.installed?.hostSmoke !== "PASS" ||
    evidence.installed.artifactSha256 !== report.artifactSha256 ||
    evidence.installed.manifestMatched !== true ||
    !Array.isArray(evidence.installations) ||
    evidence.installations.length !== 2 ||
    !["1.147.0", "1.149.0"].every((editor) =>
      evidence.installations.some(
        (result) =>
          result.qualification?.editor === editor &&
          verifyV1InstalledScope(result.qualification, version) &&
          result.qualification.runtime === "PASS" &&
          result.artifactSha256 === report.artifactSha256 &&
          result.hostSmoke === "PASS" &&
          result.manifestMatched === true &&
          result.verifiedFiles === verifiedFiles &&
          result.lifecycle?.cleanInstall === "PASS" &&
          result.lifecycle?.uninstall === "PASS" &&
          result.lifecycle?.workspacePreserved === true,
      ),
    ) ||
    evidence.installed.verifiedFiles !== verifiedFiles ||
    !isDeepStrictEqual(evidence.installed, evidence.installations[0])
  )
    throw Error("RELEASE_ARTIFACT_MISMATCH");
  if (evidence.upgradeStatus === "PASS") {
    if (!Array.isArray(evidence.upgrades) || evidence.upgrades.length !== 2 ||
      !["1.147.0", "1.149.0"].every(editor => evidence.upgrades.some(result => {
        const u = result.lifecycle?.upgrade;
        return result.qualification?.editor === editor && verifyV1InstalledScope(result.qualification, version) &&
          result.hostSmoke === "PASS" && result.artifactSha256 === report.artifactSha256 &&
          result.manifestMatched === true && result.verifiedFiles === verifiedFiles &&
          result.lifecycle?.workspacePreserved === true && result.lifecycle?.uninstall === "PASS" &&
          u?.result === "PASS" && isUpgrade(u.fromVersion, version) && digest(u.fromSha256) &&
          u.fromSha256 === evidence.upgrades[0].lifecycle.upgrade.fromSha256 &&
          u.toVersion === version && u.toSha256 === report.artifactSha256;
      }))) fail();
  } else if (evidence.upgradeStatus !== undefined &&
      (evidence.upgradeStatus !== "NOT_RUN" || !Array.isArray(evidence.upgrades) || evidence.upgrades.length)) fail();
  if (options.publication) requireV1PublicationUpgrade(evidence, version, options.priorSha256);
  return {
    artifact: basename(file),
    sha256: report.artifactSha256,
    version,
    sourceSha,
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [directory, version, sourceSha, ...rest] = process.argv.slice(2);
  if (!directory || (rest.length && (rest.length !== 1 || rest[0] !== "--publication")))
    throw Error("Usage: verify-release DIRECTORY VERSION SOURCE_SHA [--publication]");
  const options = rest.length ? {publication:true,priorSha256:process.env.PERSISTIVO_PRIOR_SHA256} : {};
  console.log(JSON.stringify(await verifyRelease(directory, version, sourceSha, options)));
}
