import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  writeFile,
  rm,
  mkdir,
  symlink,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import {
  parseProjectIndex,
  parseRetentionPolicy,
  planRetention,
} from "../dist/packages/core/src/project-index.js";
import {
  reviewIndexedProject,
  compareIndexedProjects,
  retentionReview,
} from "../dist/packages/adapters/src/project-index-analysis.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const index = (projects) => ({
  schemaVersion: 1,
  kind: "project-index",
  projects,
});
const p = (id, directory) => ({ id, directory, manifest: "manifest.json" });
const policy = {
  schemaVersion: 1,
  kind: "runtime-retention-review",
  asOf: "2026-12-01T00:00:00.000Z",
  days: 30,
  keep: 1,
};
test("index rejects duplicate names, overlap, traversal and unknown fields", () => {
  for (const items of [
    [p("a", "a"), p("A", "b")],
    [p("a", "a"), p("b", "A/sub")],
    [p("a", "../other")],
    [{ ...p("a", "a"), password: "secret" }],
  ])
    assert.throws(() => parseProjectIndex(index(items)));
});
test("retention protects incomplete, corrupt, missing evidence, future and residual claims", () => {
  const row = (runId, status, residual, evidence, lastAt) => ({
    runId,
    status,
    residual,
    evidence,
    lastAt,
  });
  const rows = [
    row("a", "TERMINAL", false, true, "2026-11-30T00:00:00.000Z"),
    row("b", "TERMINAL", false, true, "2026-09-01T00:00:00.000Z"),
    row("c", "INTERRUPTED", false, true, "2026-09-01T00:00:00.000Z"),
    row("d", "CORRUPT", null, false, null),
    row("e", "TERMINAL", true, true, "2026-09-01T00:00:00.000Z"),
    row("f", "TERMINAL", false, false, "2026-09-01T00:00:00.000Z"),
    row("g", "TERMINAL", false, true, "2027-01-01T00:00:00.000Z"),
  ];
  const r = planRetention(rows, parseRetentionPolicy(policy));
  assert.equal(r.reviewExpiry, 1);
  assert.equal(r.protected, 5);
  assert.equal(r.deleted, 0);
  assert.equal(r.automaticDeletion, false);
  assert.throws(() => parseRetentionPolicy({ ...policy, days: 0 }));
  assert.throws(() =>
    parseRetentionPolicy({ ...policy, asOf: "2026-02-30T00:00:00.000Z" }),
  );
});
test("separate projects compare changed bytes without loading the other root for a single review", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-projects-")),
  );
  try {
    const save = (f, v) => writeFile(join(root, f), JSON.stringify(v));
    for (const [dir, sql] of [
      ["before", "CREATE TABLE a (id integer);"],
      ["after", "CREATE TABLE a (id bigint);"],
    ]) {
      await mkdir(join(root, dir));
      await writeFile(join(root, dir, "V1__a.sql"), sql);
      await save(dir + "/manifest.json", {
        schemaVersion: 1,
        kind: "framework-sql-export",
        framework: "flyway",
        engine: "postgresql",
        version: "16.16",
        entries: [
          {
            id: "1",
            path: "V1__a.sql",
            sha256: createHash("sha256").update(sql).digest("hex"),
            dependsOn: [],
          },
        ],
      });
    }
    await save(
      "index.json",
      index([
        p("base", "before"),
        p("current", "after"),
        p("unavailable", "missing"),
      ]),
    );
    const r = await reviewIndexedProject(root, "index.json", "base");
    assert.equal(r.files, 1);
    assert.equal(r.projectCount, 3);
    assert.equal(r.executable, false);
    const d = await compareIndexedProjects(root, "index.json", "base:current");
    assert.equal(d.changes[0].change, "BYTES_CHANGED");
    assert.doesNotMatch(JSON.stringify(d), /V1__a|CREATE TABLE/);
    assert.equal(
      (await dispatch(["project-compare", root, "index.json", "base:current"]))
        .code,
      4,
    );
    await symlink(
      join(root, "before"),
      join(root, "alias"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await save("bad.json", index([p("bad", "alias")]));
    await assert.rejects(
      reviewIndexedProject(root, "bad.json", "bad"),
      /UNSAFE_PROJECT_DIRECTORY/,
    );
    await save("retention.json", policy);
    assert.equal((await retentionReview(root, "retention.json")).deleted, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
