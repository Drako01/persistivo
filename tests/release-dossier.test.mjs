import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { analyzeProject } from "../dist/packages/adapters/src/metadata-analysis.js";
import { buildOfflineEvidence } from "../dist/packages/core/src/offline-evidence.js";
import {
  parseReleaseDossier,
  summarizeReadiness,
  readinessIds,
} from "../dist/packages/core/src/release-readiness.js";
import { reviewReleaseDossier } from "../dist/packages/adapters/src/release-dossier.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const hash = (b) => createHash("sha256").update(b).digest("hex");
async function setup(sql, fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-dossier-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(join(root, "migrations", "1_a.sql"), sql);
    const config = JSON.stringify({
      schemaVersion: 1,
      engine: "postgresql",
      version: "16.16",
      directory: "migrations",
      mode: "offline",
    });
    await writeFile(join(root, "config.json"), config);
    const { report } = await analyzeProject(root, "config.json");
    const dossier = {
      schemaVersion: 1,
      kind: "release-dossier",
      project: { file: "config.json", sha256: hash(config) },
      offlineReportSha256: hash(JSON.stringify(buildOfflineEvidence(report))),
      policy: null,
      draft: null,
      suite: null,
      statement: null,
    };
    const save = async (d) =>
      writeFile(join(root, "dossier.json"), JSON.stringify(d));
    await save(dossier);
    await fn(root, dossier, save);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test("clean static review does not qualify release or infer missing runtime evidence", async () =>
  setup("CREATE TABLE a (id integer);", async (root, d) => {
    const r = await reviewReleaseDossier(root, "dossier.json");
    assert.equal(r.counts.matched, 2);
    assert.equal(r.verdict, "INCONCLUSIVE");
    assert.equal(r.publicationAuthorized, false);
    for (const fmt of ["json", "markdown", "junit"]) {
      const c = await dispatch(["release-review", root, "dossier.json", fmt]);
      assert.equal(c.code, 4);
      assert.ok(c.stdout);
      assert.doesNotMatch(c.stdout, /CREATE TABLE|1_a.sql/);
    }
    const xml = await dispatch([
      "release-review",
      root,
      "dossier.json",
      "junit",
    ]);
    assert.match(xml.stdout, /errors="1"/);
  }));
test("critical static risk blocks even if all declared digests match", async () =>
  setup("DROP TABLE a;", async (root) => {
    const r = await reviewReleaseDossier(root, "dossier.json");
    assert.equal(r.staticOpen.critical, 1);
    assert.equal(r.verdict, "BLOCKED");
    assert.equal(r.checks.find((c) => c.id === "static-risk").state, "BLOCKED");
  }));
test("source drift and invalid digest block; user cannot insert gate statuses", async () =>
  setup("CREATE TABLE a (id integer);", async (root, d, save) => {
    await writeFile(join(root, "migrations", "1_a.sql"), "DROP TABLE a;");
    const r = await reviewReleaseDossier(root, "dossier.json");
    assert.equal(r.checks[0].state, "INCONSISTENT");
    for (const patch of [
      { verdict: "PASS" },
      { project: { file: "../config.json", sha256: d.project.sha256 } },
      { draft: null, suite: { file: "suite.json", sha256: d.project.sha256 } },
      { policy: d.project },
    ])
      assert.throws(() => parseReleaseDossier({ ...d, ...patch }));
    assert.throws(() =>
      summarizeReadiness(readinessIds.map((id) => ({ id, state: "PASS" }))),
    );
  }));

test("M5 local gate keeps exact bound release dossier separate and rejects stale dossier", async () =>
  setup("CREATE TABLE a (id integer);", async (root, d, save) => {
    const { reviewM5StaticProject } = await import(
      "../dist/packages/adapters/src/m5-evidence-review.js"
    );
    const { reviewM5Policy } = await import(
      "../dist/packages/adapters/src/m5-policy-review.js"
    );
    const selection = {
      schemaVersion: 1,
      kind: "static",
      engine: "postgresql",
      version: "16.16",
      directory: "migrations",
    };
    const evidence = await reviewM5StaticProject(
      root,
      selection.engine,
      selection.version,
      selection.directory,
    );
    const policy = {
      schemaVersion: 2,
      kind: "m5-local-policy",
      scope: "static-review",
      mode: "strict",
      current: { selection, sha256: evidence.sha256 },
      baseline: null,
      dossier: { file: "dossier.json", sha256: hash(JSON.stringify(d)) },
    };
    await writeFile(join(root, "m5-policy.json"), JSON.stringify(policy));
    const result = await reviewM5Policy(root, "m5-policy.json");
    assert.equal(result.verdict, "PASS");
    assert.equal(result.dossier.verdict, "INCONCLUSIVE");
    assert.equal(
      result.dossier.checks.find((c) => c.id === "signed-provenance").state,
      "NOT_RUN",
    );
    assert.equal(result.publicationAuthorized, false);
    await save({ ...d, offlineReportSha256: "0".repeat(64) });
    await assert.rejects(reviewM5Policy(root, "m5-policy.json"), /STALE/);
  }));
