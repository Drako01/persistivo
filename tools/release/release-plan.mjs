import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const requiredJobs = [
  "offline-core (ubuntu-latest)",
  "offline-core (windows-latest)",
  "offline-core (macos-latest)",
  "Installed VSIX E2E",
];
const deny = (message) => {
  throw Error("RELEASE_DENIED: " + message);
};

function validateReleaseManifest(manifest) {
  if (
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(
      manifest.version ?? "",
    ) ||
    manifest.name !== "persistivo" ||
    manifest.publisher !== "armotusitio" ||
    manifest.private !== false ||
    manifest.preview !== false
  )
    deny("release manifest");
}

/** The first stable release needs owner-reviewed local evidence in addition to
 * hosted Quality. Digests identify the retained reports; they are not signatures
 * or a substitute for the owner actually inspecting them. */
export function validateV1Acceptance(acceptance) {
  const v = acceptance?.v1;
  const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  const fields = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
  if (acceptance?.status !== "qualified" ||
      !fields(v, ["reviewedSourceSha","priorVsixSha256","localReports","ownerAcceptance","operatorAcceptance","visualAcceptance"]) ||
      typeof v.reviewedSourceSha !== "string" || !/^[a-f0-9]{40}$/.test(v.reviewedSourceSha) ||
      !digest(v.priorVsixSha256) ||
      !Array.isArray(v.localReports) || v.localReports.length !== 3 ||
      !["windows","wsl","contracts"].every(platform =>
        v.localReports.filter(r => fields(r, ["platform","sourceSha","result","logSha256"]) && r.platform === platform && r.sourceSha === v.reviewedSourceSha &&
          r.result === "PASS" && digest(r.logSha256)).length === 1) ||
      new Set(v.localReports.map(r=>r.logSha256)).size !== 3 ||
      v.ownerAcceptance !== true || v.operatorAcceptance !== true || v.visualAcceptance !== true)
    deny("1.0.0 independent acceptance");
  return v;
}

/** After local qualification only acceptance and changelog bytes may change. */
export function validateV1ReviewedFiles(files) {
  const allowed = new Set(["release/acceptance.json", "CHANGELOG.md"]);
  if (!Array.isArray(files) || files.length < 1 || files.length > 2 ||
      !files.some(file => file?.filename === "release/acceptance.json") ||
      new Set(files.map(file => file?.filename)).size !== files.length ||
      files.some(file => !allowed.has(file?.filename) || file?.status !== "modified"))
    deny("1.0.0 reviewed source changed");
}

export function validateReleaseMetadata({ manifest, changelog, acceptance }) {
  validateReleaseManifest(manifest);
  const version = manifest.version;
  if (
    !changelog
      .split(/\r?\n/)
      .some((line) =>
        new RegExp(
          "^## \\[" +
            version.replaceAll(".", "\\.") +
            "\\] — \\d{4}-\\d{2}-\\d{2}$",
        ).test(line),
      )
  )
    deny("finalized changelog");
  if (
    acceptance?.schemaVersion !== 1 ||
    acceptance.version !== version ||
    (acceptance.status !== "qualified" &&
      acceptance.status !== "owner-authorized-documentation-patch" &&
      acceptance.status !== "owner-authorized-release-repair") ||
    acceptance.minimumEditor !== "1.147.0" ||
    !Array.isArray(acceptance.screenshots) ||
    acceptance.screenshots.length < 2
  )
    deny("production acceptance");
  if (version === "1.0.0") validateV1Acceptance(acceptance);
  return version;
}

export function releasePlan({ env, manifest, changelog, acceptance, get }) {
  const {
    GITHUB_SHA: sha,
    GITHUB_REPOSITORY: repo,
    GITHUB_REF: ref,
    GITHUB_EVENT_NAME: event,
  } = env;
  if (repo !== "Drako01/persistivo" || !/^[a-f0-9]{40}$/.test(sha ?? ""))
    deny("repository or revision");
  validateReleaseManifest(manifest);
  const version = manifest.version;
  const automatic = event === "push" && ref === "refs/heads/main";
  if (automatic) {
    const before = env.PREVIOUS_SHA;
    if (!/^[a-f0-9]{40}$/.test(before ?? "") || /^0{40}$/.test(before))
      deny("previous main revision");
    const prior = get(`contents/package.json?ref=${before}`);
    if (prior.encoding !== "base64") deny("previous manifest encoding");
    const priorVersion = JSON.parse(
      Buffer.from(prior.content, "base64").toString("utf8"),
    ).version;
    if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(priorVersion ?? ""))
      deny("previous manifest version");
    if (version === priorVersion) {
      if (
        acceptance?.status !== "owner-authorized-release-repair" ||
        acceptance.repairOf !== before
      )
        return { publish: "false" };
    } else {
      const parts = version.split(".").map(Number),
        old = priorVersion.split(".").map(Number);
      const first = parts.findIndex((part, index) => part !== old[index]);
      if (first < 0 || parts[first] <= old[first])
        deny("version must increase");
    }
  } else if (event === "push") {
    if (ref !== "refs/tags/v" + version) deny("exact version tag required");
  } else if (event === "workflow_dispatch") {
    if (
      ref !== "refs/heads/main" ||
      env.CONFIRMATION !== "PUBLISH_PERSISTIVO" ||
      env.REQUESTED_VERSION !== version
    )
      deny("manual confirmation or version");
  } else deny("event");
  validateReleaseMetadata({ manifest, changelog, acceptance });
  if (get("branches/main").commit.sha !== sha)
    deny("release must equal current main");
  const prs = get(`commits/${sha}/pulls?per_page=100`).filter(
    (pr) =>
      pr.merge_commit_sha === sha &&
      pr.merged_at &&
      pr.base?.ref === "main" &&
      pr.head?.repo?.full_name === repo &&
      /^[a-f0-9]{40}$/.test(pr.head?.sha ?? ""),
  );
  if (prs.length !== 1) deny("one merged same-repository PR required");
  const head = prs[0].head.sha;
  if (version === "1.0.0") {
    const v = validateV1Acceptance(acceptance);
    // The only changes after owner qualification may finalize acceptance and
    // the changelog. Quality still tests the exact resulting merged tree.
    if (v.reviewedSourceSha === head) deny("1.0.0 reviewed source changed");
    const comparison = get("compare/"+v.reviewedSourceSha+"..."+head);
    if (comparison.status !== "ahead" || comparison.behind_by !== 0)
      deny("1.0.0 reviewed source changed");
    validateV1ReviewedFiles(comparison.files);
  }
  if (acceptance.status === "owner-authorized-release-repair") {
    const parent = get(`git/commits/${sha}`).parents?.[0]?.sha;
    if (
      version !== "0.1.1" ||
      acceptance.repairOf !== "161e48fb37a5d602d15fe0f40b305af16ae8d59b" ||
      parent !== acceptance.repairOf
    )
      deny("release repair binding");
    const allowed = new Set([
      "package.json",
      "release/acceptance.json",
      ".github/workflows/publish.yml",
      "tools/release/package-candidate.mjs",
      "tools/release/release-plan.mjs",
      "tools/release/publish-github-release.sh",
      "tests/release-plan.test.mjs",
      "tests/github-release.test.mjs",
      "tests/readme-screenshots.test.mjs",
      "README.md",
      "AGENTS.md",
      "docs/PROMPT_MAESTRO.md",
      "docs/RELEASING.md",
      "docs/ROADMAP.md",
      "docs/ACCEPTANCE_CHECKLIST.md",
      "docs/CONTINUITY_STATE.md",
      "CHANGELOG.md",
    ]);
    const files = get(`pulls/${prs[0].number}/files?per_page=100`);
    if (
      !Array.isArray(files) ||
      !files.length ||
      files.length >= 100 ||
      files.some(
        (file) => !allowed.has(file.filename) || file.status !== "modified",
      )
    )
      deny("release repair scope");
    const manifestPatch = files.find(
      (file) => file.filename === "package.json",
    );
    const changes = (manifestPatch?.patch ?? "")
      .split("\n")
      .filter((line) => /^[+-]/.test(line) && !/^(---|\+\+\+)/.test(line))
      .map((line) => line.trim());
    if (
      JSON.stringify(changes) !==
      JSON.stringify([
        '-    "assets/screenshots/*.jpg",',
        '-    "assets/screenshots/*.png"',
        '+    "assets/screenshots/*.jpg"',
      ])
    )
      deny("release repair manifest");
  }
  if (acceptance.status === "owner-authorized-documentation-patch") {
    const allowed = new Set([
      "README.md",
      "docs/README_ES.md",
      "docs/README_PT.md",
      "docs/ROADMAP.md",
      "docs/ACCEPTANCE_CHECKLIST.md",
      "docs/CONTINUITY_STATE.md",
      "docs/RELEASING.md",
      "CHANGELOG.md",
      "package.json",
      "release/acceptance.json",
      ".github/workflows/quality.yml",
      ".github/workflows/publish.yml",
      "AGENTS.md",
      "docs/PROMPT_MAESTRO.md",
      "tools/release/build-inventory.mjs",
      "tools/release/inspect-vsix.mjs",
      "tools/release/publish-github-release.sh",
      "tests/build-inventory.test.mjs",
      "tests/github-release.test.mjs",
      "tools/release/release-plan.mjs",
      "tests/release-plan.test.mjs",
      "tests/readme-screenshots.test.mjs",
    ]);
    const screenshotRename = (file) =>
      file.status === "renamed" &&
      /^assets\/screenshots\/[a-z0-9-]+\.jpg$/.test(file.filename) &&
      file.previous_filename === file.filename.replace(/\.jpg$/, ".png") &&
      file.changes === 0;
    const pr = prs[0];
    const files = get(`pulls/${pr.number}/files?per_page=100`);
    if (
      !Array.isArray(files) ||
      files.length === 0 ||
      files.length >= 100 ||
      files.some(
        (file) =>
          !screenshotRename(file) &&
          (!allowed.has(file.filename) ||
            !["added", "modified"].includes(file.status)),
      ) ||
      !files.some((file) => file.filename === "README.md") ||
      !files.some((file) => file.filename === "package.json")
    )
      deny("documentation patch scope");
    const manifestPatch = files.find(
      (file) => file.filename === "package.json",
    );
    const changed = (manifestPatch.patch ?? "")
      .split("\n")
      .filter((line) => /^[+-]/.test(line) && !/^(---|\+\+\+)/.test(line));
    const versionChanges = changed.filter(
      (line) => line !== '+    "assets/screenshots/*.jpg",',
    );
    const previous = /^-\s*"version": "(\d+)\.(\d+)\.(\d+)",$/.exec(
      versionChanges[0] ?? "",
    );
    if (
      manifestPatch.status !== "modified" ||
      versionChanges.length !== 2 ||
      changed.length > 3 ||
      !previous ||
      version !==
        [previous[1], previous[2], Number(previous[3]) + 1].join(".") ||
      versionChanges[1]?.trim() !== '+  "version": "' + version + '",'
    )
      deny("documentation patch manifest");
  }
  if (
    get(`git/commits/${head}`).tree.sha !== get(`git/commits/${sha}`).tree.sha
  )
    deny("tested and merged trees differ");
  const runs = get(
    `actions/runs?head_sha=${head}&event=pull_request&per_page=100`,
  )
    .workflow_runs.filter(
      (run) =>
        run.head_sha === head &&
        run.event === "pull_request" &&
        run.status === "completed" &&
        run.conclusion === "success" &&
        run.path === ".github/workflows/quality.yml",
    )
    .sort((a, b) => b.id - a.id);
  if (!runs.length) deny("successful exact-head Quality required");
  const run = runs[0],
    jobs = get(`actions/runs/${run.id}/jobs?per_page=100`).jobs;
  for (const name of requiredJobs) {
    const matched = jobs.filter((job) => job.name === name);
    if (matched.length !== 1 || matched[0].conclusion !== "success")
      deny("missing or failed " + name);
  }
  const artifacts = get(
    `actions/runs/${run.id}/artifacts?per_page=100`,
  ).artifacts.filter(
    (artifact) =>
      artifact.name === "persistivo-verified-vsix" && !artifact.expired,
  );
  if (artifacts.length !== 1) deny("unexpired qualified artifact required");
  return { publish: "true", version, run_id: String(run.id), source_sha: head };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const get = (endpoint) =>
    JSON.parse(
      execFileSync("gh", ["api", `repos/Drako01/persistivo/${endpoint}`], {
        encoding: "utf8",
        timeout: 30000,
        maxBuffer: 2 * 1024 * 1024,
      }),
    );
  const plan = releasePlan({
    env: process.env,
    get,
    manifest: JSON.parse(readFileSync("package.json", "utf8")),
    acceptance: JSON.parse(readFileSync("release/acceptance.json", "utf8")),
    changelog: readFileSync("CHANGELOG.md", "utf8"),
  });
  for (const [key, value] of Object.entries(plan))
    console.log(`${key}=${value}`);
}
