import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewM5StaticProject } from "../dist/packages/adapters/src/m5-evidence-review.js";
import { reviewM5Policy } from "../dist/packages/adapters/src/m5-policy-review.js";
import { evaluateM5LocalClaims } from "../dist/packages/core/src/m5-local-gate.js";
import { evaluateM5Gate } from "../dist/packages/core/src/m5-evidence.js";
test("local static gate is scoped, exact-digest bound, and cannot authorize release", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m5-policy-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const sql = join(root, "migrations", "001_create.sql"),
      selection = {
        schemaVersion: 1,
        kind: "static",
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
      };
    await writeFile(sql, "CREATE TABLE accounts (id integer PRIMARY KEY);");
    const before = await reviewM5StaticProject(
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
      current: { selection, sha256: before.sha256 },
      baseline: null,
      dossier: null,
    };
    const write = async (v) =>
      writeFile(join(root, "policy.json"), JSON.stringify(v));
    await write(policy);
    const result = await reviewM5Policy(root, "policy.json");
    assert.equal(result.verdict, "PASS");
    assert.equal(result.exitCode, 0);
    assert.equal(result.release, "INCONCLUSIVE");
    assert.equal(result.publicationAuthorized, false);
    assert.equal(evaluateM5Gate(before, "strict").verdict, "BLOCKED");
    await writeFile(sql, "DROP TABLE accounts;");
    await assert.rejects(reviewM5Policy(root, "policy.json"), /STALE/);
    const after = await reviewM5StaticProject(
      root,
      selection.engine,
      selection.version,
      selection.directory,
    );
    assert.equal(
      evaluateM5LocalClaims(after, "static-review", "strict").verdict,
      "FAIL",
    );
    assert.equal(
      evaluateM5LocalClaims(
        after,
        "static-review",
        "regression-only",
        before,
        before.sha256,
      ).verdict,
      "FAIL",
    );
    await write({
      ...policy,
      current: {
        selection: {
          schemaVersion: 1,
          kind: "import",
          file: "report.json",
          sha256: after.sha256,
        },
        sha256: after.sha256,
      },
    });
    await assert.rejects(reviewM5Policy(root, "policy.json"), /PROVENANCE/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
