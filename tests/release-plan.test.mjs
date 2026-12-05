import assert from "node:assert/strict";
import test from "node:test";
import {
  releasePlan,
  requiredJobs,
  validateReleaseMetadata,
} from "../tools/release/release-plan.mjs";

function fixture() {
  const main = "a".repeat(40),
    head = "b".repeat(40),
    tree = "c".repeat(40);
  const data = new Map([
    ["branches/main", { commit: { sha: main } }],
    [
      `commits/${main}/pulls?per_page=100`,
      [
        {
          number: 31,
          merge_commit_sha: main,
          merged_at: "2026-12-02",
          base: { ref: "main" },
          head: { sha: head, repo: { full_name: "Drako01/persistivo" } },
        },
      ],
    ],
    [`git/commits/${main}`, { tree: { sha: tree } }],
    [`git/commits/${head}`, { tree: { sha: tree } }],
    [
      `actions/runs?head_sha=${head}&event=pull_request&per_page=100`,
      {
        workflow_runs: [
          {
            id: 9,
            head_sha: head,
            event: "pull_request",
            path: ".github/workflows/quality.yml",
            status: "completed",
            conclusion: "success",
          },
        ],
      },
    ],
    [
      "actions/runs/9/jobs?per_page=100",
      { jobs: requiredJobs.map((name) => ({ name, conclusion: "success" })) },
    ],
    [
      "actions/runs/9/artifacts?per_page=100",
      { artifacts: [{ name: "persistivo-verified-vsix", expired: false }] },
    ],
  ]);
  return {
    data,
    env: {
      GITHUB_REPOSITORY: "Drako01/persistivo",
      GITHUB_SHA: main,
      GITHUB_REF: "refs/tags/v0.1.0",
      GITHUB_EVENT_NAME: "push",
    },
    manifest: {
      name: "persistivo",
      publisher: "armotusitio",
      version: "0.1.0",
      private: false,
      preview: false,
    },
    changelog: "# Changelog\n\n## [0.1.0] — 2026-12-02\n",
    acceptance: {
      schemaVersion: 1,
      version: "0.1.0",
      status: "qualified",
      minimumEditor: "1.147.0",
      screenshots: ["one", "two"],
    },
    get(endpoint) {
      assert.ok(data.has(endpoint), endpoint);
      return structuredClone(data.get(endpoint));
    },
  };
}
test("release consumes only the exact qualified pre-merge artifact", () => {
  assert.deepEqual(releasePlan(fixture()), {
    publish: "true",
    version: "0.1.0",
    run_id: "9",
    source_sha: "b".repeat(40),
  });
});
test("manual recovery requires main, typed authorization and the exact version", () => {
  const f = fixture();
  f.env = {
    ...f.env,
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REF: "refs/heads/main",
    CONFIRMATION: "PUBLISH_PERSISTIVO",
    REQUESTED_VERSION: "0.1.0",
  };
  assert.equal(releasePlan(f).version, "0.1.0");
  for (const patch of [
    { CONFIRMATION: "" },
    { REQUESTED_VERSION: "0.2.0" },
    { GITHUB_REF: "refs/heads/feature" },
  ])
    assert.throws(
      () => releasePlan({ ...f, env: { ...f.env, ...patch } }),
      /RELEASE_DENIED/,
    );
});
test("ordinary merges, prereleases and unqualified acceptance cannot publish", () => {
  const mutations = [
    (f) => (f.env.GITHUB_REF = "refs/heads/feature"),
    (f) => (f.env.GITHUB_REPOSITORY = "attacker/persistivo"),
    (f) => (f.manifest.version = "0.1.0-dev"),
    (f) => (f.manifest.private = true),
    (f) => (f.manifest.preview = true),
    (f) => (f.acceptance.status = "pending"),
    (f) => (f.changelog = "## [0.1.0] — unreleased"),
  ];
  for (const mutate of mutations) {
    const f = fixture();
    mutate(f);
    assert.throws(() => releasePlan(f), /RELEASE_DENIED/);
  }
});
test("tree divergence, failed checks, wrong workflow and expired artifacts block publication", () => {
  for (const mutate of [
    (f) =>
      f.data.set(`git/commits/${"b".repeat(40)}`, {
        tree: { sha: "d".repeat(40) },
      }),
    (f) =>
      (f.data.get("actions/runs/9/jobs?per_page=100").jobs[0].conclusion =
        "failure"),
    (f) => f.data.get("actions/runs/9/jobs?per_page=100").jobs.pop(),
    (f) =>
      (f.data.get(
        "actions/runs/9/artifacts?per_page=100",
      ).artifacts[0].expired = true),
    (f) =>
      (f.data.get(
        `actions/runs?head_sha=${"b".repeat(40)}&event=pull_request&per_page=100`,
      ).workflow_runs[0].path = ".github/workflows/untrusted.yml"),
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => releasePlan(f), /RELEASE_DENIED/);
  }
});

test("explicit owner documentation patch authorization retains scope and quality gates", () => {
  const f = fixture();
  f.acceptance.status = "owner-authorized-documentation-patch";
  f.acceptance.version = "0.1.1";
  f.manifest.version = "0.1.1";
  f.env.GITHUB_REF = "refs/tags/v0.1.1";
  f.changelog = "# Changelog\n\n## [0.1.1] — 2026-12-02\n";
  const endpoint = "pulls/31/files?per_page=100";
  const files = [
    { filename: "README.md", status: "modified" },
    {
      filename: "package.json",
      status: "modified",
      patch: '-  "version": "0.1.0",\n+  "version": "0.1.1",',
    },
  ];
  f.data.set(endpoint, files);
  assert.equal(releasePlan(f).version, "0.1.1");
  f.data.set(endpoint, [
    ...files,
    {
      filename: "assets/screenshots/overview.jpg",
      previous_filename: "assets/screenshots/overview.png",
      status: "renamed",
      changes: 0,
    },
  ]);
  assert.equal(releasePlan(f).version, "0.1.1");
  f.data.set(endpoint, [
    ...files,
    { filename: "packages/core/src/unsafe.ts", status: "modified" },
  ]);
  assert.throws(() => releasePlan(f), /documentation patch scope/);
  f.data.set(endpoint, [
    files[0],
    { ...files[1], patch: files[1].patch + '\n+  "extra": true,' },
  ]);
  assert.throws(() => releasePlan(f), /documentation patch manifest/);
  f.data.set(endpoint, files);
  f.data.get("actions/runs/9/jobs?per_page=100").jobs.pop();
  assert.throws(() => releasePlan(f), /missing or failed/);
});

test("qualified version bumps on main publish automatically; ordinary merges skip", () => {
  const f = fixture();
  const before = "d".repeat(40);
  f.env.GITHUB_REF = "refs/heads/main";
  f.env.PREVIOUS_SHA = before;
  const key = `contents/package.json?ref=${before}`;
  const previous = (version) => ({
    encoding: "base64",
    content: Buffer.from(JSON.stringify({ version })).toString("base64"),
  });
  f.data.set(key, previous("0.0.9"));
  assert.equal(releasePlan(f).publish, "true");
  f.data.set(key, previous("0.1.0"));
  assert.deepEqual(releasePlan(f), { publish: "false" });
  f.data.set(key, previous("0.1.1"));
  assert.throws(() => releasePlan(f), /version must increase/);
  f.data.set(key, previous("0.0.9"));
  f.data.get("actions/runs/9/jobs?per_page=100").jobs.pop();
  assert.throws(() => releasePlan(f), /missing or failed/);
});

test("same-version automatic repair is limited to the authorized failed release", () => {
  const f = fixture();
  const before = "161e48fb37a5d602d15fe0f40b305af16ae8d59b";
  f.env.GITHUB_REF = "refs/heads/main";
  f.env.PREVIOUS_SHA = before;
  f.manifest.version = "0.1.1";
  f.acceptance.version = "0.1.1";
  f.acceptance.status = "owner-authorized-release-repair";
  f.acceptance.repairOf = before;
  f.changelog = "## [0.1.1] — 2026-12-02\n";
  f.data.set(`contents/package.json?ref=${before}`, {
    encoding: "base64",
    content: Buffer.from('{"version":"0.1.1"}').toString("base64"),
  });
  f.data.get(`git/commits/${f.env.GITHUB_SHA}`).parents = [{ sha: before }];
  const key = "pulls/31/files?per_page=100";
  f.data.set(key, [
    {
      filename: "package.json",
      status: "modified",
      patch: [
        '-    "assets/screenshots/*.jpg",',
        '-    "assets/screenshots/*.png"',
        '+    "assets/screenshots/*.jpg"',
      ].join("\n"),
    },
  ]);
  assert.equal(releasePlan(f).publish, "true");
  f.data.get(key).push({
    filename: "packages/core/src/unsafe.ts",
    status: "modified",
  });
  assert.throws(() => releasePlan(f), /release repair scope/);
});

test("pre-merge metadata gate rejects pending or mismatched release acceptance", () => {
  const f = fixture();
  assert.equal(validateReleaseMetadata(f), "0.1.0");
  for (const acceptance of [
    { ...f.acceptance, status: "pending" },
    { ...f.acceptance, version: "0.2.0" },
    { ...f.acceptance, schemaVersion: 2 },
    { ...f.acceptance, minimumEditor: "1.146.0" },
    { ...f.acceptance, screenshots: [] },
  ])
    assert.throws(
      () => validateReleaseMetadata({ ...f, acceptance }),
      /RELEASE_DENIED: production acceptance/,
    );
  assert.throws(
    () => validateReleaseMetadata({ ...f, changelog: "Unreleased" }),
    /RELEASE_DENIED: finalized changelog/,
  );
  assert.throws(
    () =>
      validateReleaseMetadata({
        ...f,
        manifest: { ...f.manifest, version: "0.1.0-dev" },
      }),
    /RELEASE_DENIED: release manifest/,
  );
});

test("qualified metadata alone never authorizes publication without exact CI", () => {
  const f = fixture();
  assert.equal(validateReleaseMetadata(f), f.manifest.version);
  f.data.get("actions/runs/9/jobs?per_page=100").jobs.pop();
  assert.throws(() => releasePlan(f), /missing or failed/);
});

test("same-version qualified recovery is manual and keeps exact artifact gates", () => {
  const f = fixture();
  const before = "d".repeat(40);
  f.env.GITHUB_REF = "refs/heads/main";
  f.env.PREVIOUS_SHA = before;
  f.data.set(`contents/package.json?ref=${before}`, {
    encoding: "base64",
    content: Buffer.from('{"version":"0.1.0"}').toString("base64"),
  });
  assert.deepEqual(releasePlan(f), { publish: "false" });
  f.env.GITHUB_EVENT_NAME = "workflow_dispatch";
  f.env.CONFIRMATION = "PUBLISH_PERSISTIVO";
  f.env.REQUESTED_VERSION = f.manifest.version;
  assert.equal(releasePlan(f).publish, "true");
  f.data.get("actions/runs/9/artifacts?per_page=100").artifacts[0].expired =
    true;
  assert.throws(() => releasePlan(f), /unexpired qualified artifact/);
});

test("1.0 stable release cannot bypass independent local acceptance or change reviewed code", () => {
  const f = fixture();
  f.manifest.version = "1.0.0";
  f.acceptance.version = "1.0.0";
  f.env.GITHUB_REF = "refs/tags/v1.0.0";
  f.changelog = "## [1.0.0] — 2026-12-04\n";
  assert.throws(() => releasePlan(f), /1.0.0 independent acceptance/);
  const reviewedSourceSha = "e".repeat(40);
  f.acceptance.v1 = {
    reviewedSourceSha,
    priorVsixSha256: "f".repeat(64),
    ownerAcceptance: true,
    operatorAcceptance: true,
    visualAcceptance: true,
    localReports: ["windows", "wsl", "contracts"].map((platform, i) => ({
      platform,
      sourceSha: reviewedSourceSha,
      result: "PASS",
      logSha256: String(i + 1).repeat(64),
    })),
  };
  const endpoint = "compare/" + reviewedSourceSha + "..." + "b".repeat(40);
  f.data.set(endpoint, {
    status: "ahead",
    behind_by: 0,
    files: [
      { filename: "release/acceptance.json", status: "modified" },
      { filename: "CHANGELOG.md", status: "modified" },
    ],
  });
  assert.equal(releasePlan(f).publish, "true");
  f.data
    .get(endpoint)
    .files.push({
      filename: "packages/core/src/changed.ts",
      status: "modified",
    });
  assert.throws(() => releasePlan(f), /reviewed source changed/);
  f.data.get(endpoint).files.pop();
  f.acceptance.v1.localReports[1].sourceSha = "a".repeat(40);
  assert.throws(() => releasePlan(f), /independent acceptance/);
  f.acceptance.v1.localReports[1].sourceSha = reviewedSourceSha;
  f.acceptance.v1.visualAcceptance = false;
  assert.throws(() => releasePlan(f), /independent acceptance/);
});

test("stable reviewed-file gate requires a modified acceptance and exact allowed paths", async () => {
  const { validateV1ReviewedFiles } = await import(
    "../tools/release/release-plan.mjs"
  );
  const acceptance = {
    filename: "release/acceptance.json",
    status: "modified",
  };
  assert.doesNotThrow(() =>
    validateV1ReviewedFiles([
      acceptance,
      { filename: "CHANGELOG.md", status: "modified" },
    ]),
  );
  for (const files of [
    [],
    [{ filename: "CHANGELOG.md", status: "modified" }],
    [acceptance, acceptance],
    [
      acceptance,
      { filename: "packages/core/src/unreviewed.ts", status: "modified" },
    ],
    [{ ...acceptance, status: "added" }],
  ]) {
    assert.throws(
      () => validateV1ReviewedFiles(files),
      /reviewed source changed/,
    );
  }
});

test("pre-merge gate binds stable acceptance to a real reviewed ancestor and permitted diff", async () => {
  const { checkReviewedSource } = await import(
    "../tools/release/check-release-metadata.mjs"
  );
  const reviewedSourceSha = "a".repeat(40),
    head = "b".repeat(40);
  const acceptance = {
    status: "qualified",
    v1: {
      reviewedSourceSha,
      priorVsixSha256: "c".repeat(64),
      ownerAcceptance: true,
      operatorAcceptance: true,
      visualAcceptance: true,
      localReports: ["windows", "wsl", "contracts"].map((platform, i) => ({
        platform,
        sourceSha: reviewedSourceSha,
        result: "PASS",
        logSha256: String(i + 1).repeat(64),
      })),
    },
  };
  let diff = "M\0release/acceptance.json\0M\0CHANGELOG.md\0";
  let ancestor = true,
    pending = true;
  const git = (args) => {
    if (args[0] === "rev-parse") return head + "\n";
    if (args[0] === "merge-base") {
      if (!ancestor) throw Error("not ancestor");
      return "";
    }
    if (args[0] === "show")
      return JSON.stringify({
        schemaVersion: 1,
        version: "1.0.0",
        status: pending ? "pending" : "qualified",
      });
    if (args[0] === "diff") return diff;
    throw Error("unexpected Git command");
  };
  assert.doesNotThrow(() => checkReviewedSource(acceptance, git));
  diff += "M\0packages/core/src/unreviewed.ts\0";
  assert.throws(
    () => checkReviewedSource(acceptance, git),
    /reviewed source changed/,
  );
  diff = "M\0release/acceptance.json\0";
  pending = false;
  assert.throws(() => checkReviewedSource(acceptance, git), /must be pending/);
  pending = true;
  ancestor = false;
  assert.throws(() => checkReviewedSource(acceptance, git), /not an ancestor/);
});
