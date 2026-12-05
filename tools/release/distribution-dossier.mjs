import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { registryPackageUrl, verifyRegistryArtifact } from "./verify-registry-artifact.mjs";

const registries = ["marketplace", "open-vsx"];
const conclusions = new Set(["success", "failure", "cancelled", "skipped"]);
const errorCodes = new Set([
  "REGISTRY_ARTIFACT_MISMATCH", "REGISTRY_ARTIFACT_LIMIT",
  "REGISTRY_EMPTY_BODY", "REGISTRY_REDIRECT_BLOCKED",
  "REGISTRY_HTTP_REJECTED", "REGISTRY_NOT_VISIBLE",
  "REGISTRY_TRANSPORT_UNAVAILABLE",
]);

/** Records distribution of a previously approved artifact, never grants
 * publication authority. Even skipped destinations need fresh byte evidence. */
export async function distributionDossier(input, verify = verifyRegistryArtifact) {
  const { version, artifactSha256, sourceSha, mergeSha, qualificationRunId,
    workflowRunId, workflowRunAttempt, jobs } = input;
  registryPackageUrl("marketplace", version);
  if (!/^[a-f0-9]{64}$/.test(artifactSha256 ?? "") ||
      !/^[a-f0-9]{40}$/.test(sourceSha ?? "") ||
      !/^[a-f0-9]{40}$/.test(mergeSha ?? "") ||
      ![qualificationRunId, workflowRunId, workflowRunAttempt].every(id =>
        typeof id === "string" && /^[1-9]\d{0,19}$/.test(id)) ||
      !["github-release", ...registries].every(key => conclusions.has(jobs?.[key])))
    throw Error("DISTRIBUTION_DOSSIER_INPUT");
  const destinations = await Promise.all(registries.map(async registry => {
    const job = jobs[registry];
    try {
      const receipt = await verify(registry, version, artifactSha256);
      if (receipt?.kind !== "persistivo-distribution-receipt" ||
          receipt.schemaVersion !== 1 || receipt.registry !== registry ||
          receipt.publisher !== "armotusitio" || receipt.extension !== "persistivo" ||
          receipt.version !== version || receipt.artifactSha256 !== artifactSha256 ||
          receipt.result !== "PASS" || !Number.isSafeInteger(receipt.bytes) ||
          receipt.bytes < 1 || receipt.bytes > 32 * 1024 * 1024 ||
          typeof receipt.verifiedAt !== "string" ||
          !Number.isFinite(Date.parse(receipt.verifiedAt)))
        throw Error("DISTRIBUTION_RECEIPT_INVALID");
      return { registry, job, result: "PASS", receipt: {
        registry, version, artifactSha256, bytes: receipt.bytes,
        verifiedAt: receipt.verifiedAt,
      } };
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      return { registry, job, result: "UNVERIFIED",
        reason: errorCodes.has(code) ? code : "DISTRIBUTION_VERIFICATION_FAILED" };
    }
  }));
  const github = {
    registry: "github-release", job: jobs["github-release"],
    result: jobs["github-release"] === "success" ? "PASS" : "UNVERIFIED",
    tag: "v" + version, commit: mergeSha,
    // The successful upstream job compares all six assets and resolves the tag.
    verification: "upstream-workflow",
  };
  const distributionComplete = github.result === "PASS" &&
    destinations.every(destination => destination.result === "PASS");
  const workflowClean = github.job === "success" &&
    destinations.every(destination => ["success", "skipped"].includes(destination.job));
  return {
    schemaVersion: 1, kind: "persistivo-distribution-dossier",
    version, artifactSha256, sourceSha, mergeSha,
    qualificationRunId, workflowRunId, workflowRunAttempt,
    observedAt: new Date().toISOString(),
    destinations: [github, ...destinations], distributionComplete, workflowClean,
    result: distributionComplete && workflowClean ? "PASS" : "INCOMPLETE",
    grantsPublicationAuthority: false,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await distributionDossier({
    version: process.env.VERSION, artifactSha256: process.env.EXPECTED_SHA,
    sourceSha: process.env.SOURCE_SHA, mergeSha: process.env.GITHUB_SHA,
    qualificationRunId: process.env.QUALIFICATION_RUN_ID,
    workflowRunId: process.env.GITHUB_RUN_ID,
    workflowRunAttempt: process.env.GITHUB_RUN_ATTEMPT,
    jobs: {
      "github-release": process.env.GITHUB_RELEASE_RESULT,
      marketplace: process.env.MARKETPLACE_RESULT,
      "open-vsx": process.env.OPEN_VSX_RESULT,
    },
  });
  console.log(JSON.stringify(report, null, 2));
  if (report.result !== "PASS") process.exitCode = 1;
}
