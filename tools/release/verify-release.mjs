import { readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectFile } from "./inspect-vsix.mjs";

export async function verifyRelease(directory, version, sourceSha) {
  if (
    !/^\d+\.\d+\.\d+$/.test(version ?? "") ||
    !/^[a-f0-9]{40}$/.test(sourceSha ?? "")
  )
    throw Error("INVALID_RELEASE_BINDING");
  const file = `persistivo-${version}.vsix`,
    report = await inspectFile(join(directory, file));
  const checksum = await readFile(join(directory, "SHA256SUMS"), "utf8");
  const evidence = JSON.parse(
    await readFile(join(directory, "qualification.json"), "utf8"),
  );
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
    !["1.147.0", "1.149.0"].every((version) =>
      evidence.installations.some(
        (result) =>
          result.qualification?.editor === version &&
          result.qualification.runtime === "PASS" &&
          result.artifactSha256 === report.artifactSha256 &&
          result.hostSmoke === "PASS",
      ),
    ) ||
    evidence.installed.verifiedFiles !==
      report.files.filter((f) => f.path.startsWith("extension/")).length
  )
    throw Error("RELEASE_ARTIFACT_MISMATCH");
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
  if (!directory || rest.length)
    throw Error("Usage: verify-release DIRECTORY VERSION SOURCE_SHA");
  console.log(
    JSON.stringify(await verifyRelease(directory, version, sourceSha)),
  );
}
