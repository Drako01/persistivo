// Pre-merge metadata and reviewed-source gate. Actual qualification and publication remain independent.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateReleaseMetadata, validateV1Acceptance, validateV1ReviewedFiles } from "./release-plan.mjs";

export function checkReviewedSource(acceptance, git) {
  const { reviewedSourceSha } = validateV1Acceptance(acceptance);
  const head = git(["rev-parse", "HEAD"]).trim();
  if (!/^[a-f0-9]{40}$/.test(head) || head === reviewedSourceSha)
    throw Error("RELEASE_DENIED: 1.0.0 reviewed source changed");
  try {
    git(["merge-base", "--is-ancestor", reviewedSourceSha, head]);
  } catch {
    throw Error("RELEASE_DENIED: 1.0.0 reviewed source is not an ancestor");
  }
  const old = JSON.parse(git(["show", reviewedSourceSha + ":release/acceptance.json"]));
  if (old?.schemaVersion !== 1 || old?.version !== "1.0.0" || old?.status !== "pending")
    throw Error("RELEASE_DENIED: 1.0.0 reviewed acceptance must be pending");
  const diff = git(["diff", "--name-status", "--no-renames", "-z", reviewedSourceSha, head, "--"]);
  if (!diff.endsWith("\0")) throw Error("RELEASE_DENIED: 1.0.0 reviewed source changed");
  const parts = diff.slice(0, -1).split("\0");
  if (parts.length % 2 !== 0) throw Error("RELEASE_DENIED: 1.0.0 reviewed source changed");
  const files = [];
  for (let i = 0; i < parts.length; i += 2) {
    files.push({ status: parts[i] === "M" ? "modified" : parts[i], filename: parts[i + 1] });
  }
  validateV1ReviewedFiles(files);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const acceptance = JSON.parse(readFileSync("release/acceptance.json", "utf8"));
  const version = validateReleaseMetadata({
    manifest: JSON.parse(readFileSync("package.json", "utf8")),
    changelog: readFileSync("CHANGELOG.md", "utf8"),
    acceptance,
  });
  if (version === "1.0.0") {
    const git = args => execFileSync("git", args, { encoding: "utf8", timeout: 15000, maxBuffer: 1024 * 1024 });
    checkReviewedSource(acceptance, git);
  }
  console.log("RELEASE_METADATA=PASS " + version);
}
