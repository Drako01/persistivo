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

export function releasePlan({ env, manifest, changelog, acceptance, get }) {
  const {
    GITHUB_SHA: sha,
    GITHUB_REPOSITORY: repo,
    GITHUB_REF: ref,
    GITHUB_EVENT_NAME: event,
  } = env;
  if (repo !== "Drako01/persistivo" || !/^[a-f0-9]{40}$/.test(sha ?? ""))
    deny("repository or revision");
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
  const version = manifest.version;
  if (event === "push") {
    if (ref !== "refs/tags/v" + version) deny("exact version tag required");
  } else if (event === "workflow_dispatch") {
    if (
      ref !== "refs/heads/main" ||
      env.CONFIRMATION !== "PUBLISH_PERSISTIVO" ||
      env.REQUESTED_VERSION !== version
    )
      deny("manual confirmation or version");
  } else deny("event");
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
      acceptance.status !== "owner-authorized-documentation-patch") ||
    acceptance.minimumEditor !== "1.147.0" ||
    !Array.isArray(acceptance.screenshots) ||
    acceptance.screenshots.length < 2
  )
    deny("production acceptance");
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
    const manifestPatch = files.find((file) => file.filename === "package.json");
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
      version !== [previous[1], previous[2], Number(previous[3]) + 1].join(".") ||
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
  return { version, run_id: String(run.id), source_sha: head };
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
