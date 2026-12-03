import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { readEngineDirectoryReview } from "../dist/packages/adapters/src/engine-analysis.js";

for (const [engine, version] of [
  ["postgresql", "16.16"],
  ["mysql", "8.4.4"],
  ["mariadb", "11.4.5"],
  ["sqlite", "3.49.1"],
])
  test("static gate CLI and reviewed baseline for " + engine, async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "persistivo-m2-")),
    );
    try {
      await mkdir(join(root, "migrations"));
      const config = {
        schemaVersion: 1,
        engine,
        version,
        directory: "migrations",
        mode: "offline",
      };
      await writeFile(join(root, "engine.json"), JSON.stringify(config));
      await writeFile(
        join(root, "migrations", "1_init.sql"),
        "CREATE TABLE t (id INT); CREATE INDEX ix ON t(id);",
      );
      const strict = await dispatch([
        "engine-static-gate",
        root,
        "engine.json",
      ]);
      assert.equal(strict.code, 1);
      const review = JSON.parse(strict.stdout);
      assert.equal(review.verdict, "FAIL");
      assert.equal(review.baseline.complete, true);
      assert.equal(review.release, "INCONCLUSIVE");
      assert.equal(review.executable, false);
      assert.match(review.sourceSetSha256, /^[a-f0-9]{64}$/);
      assert.match(review.configSha256, /^[a-f0-9]{64}$/);
      assert.equal(review.policySha256, null);
      const repeat = await dispatch([
        "engine-static-gate",
        root,
        "engine.json",
      ]);
      assert.deepEqual(JSON.parse(repeat.stdout), review);
      const policy = {
        schemaVersion: 2,
        engine,
        version,
        mode: "regression-only",
        baseline: review.baseline,
        policy: {
          schemaVersion: 1,
          kind: "risk-waiver-policy",
          asOf: "2020-01-01T00:00:00.000Z",
          waivers: [],
        },
      };
      await writeFile(join(root, "policy.json"), JSON.stringify(policy));
      const args = ["engine-static-gate", root, "engine.json", "policy.json"];
      const same = await dispatch(args);
      assert.equal(same.code, 0);
      const sameReview = JSON.parse(same.stdout);
      assert.equal(sameReview.verdict, "PASS");
      assert.equal(sameReview.sourceSetSha256, review.sourceSetSha256);
      assert.match(sameReview.policySha256, /^[a-f0-9]{64}$/);
      assert.ok(Number.isFinite(Date.parse(sameReview.evaluatedAt)));
      await writeFile(join(root, "migrations", "2_drop.sql"), "DROP TABLE t;");
      const regression = await dispatch(args);
      assert.equal(regression.code, 1);
      assert.equal(JSON.parse(regression.stdout).release, "INCONCLUSIVE");
      assert.notEqual(
        JSON.parse(regression.stdout).sourceSetSha256,
        review.sourceSetSha256,
      );
      await writeFile(join(root, "migrations", "2_drop.sql"), "SELECT 1;");
      const unknown = await dispatch(args);
      assert.notEqual(unknown.code, 0);
      assert.notEqual(JSON.parse(unknown.stdout).verdict, "PASS");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

test("final directory verification rejects changed bytes and added migrations", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m2-verify-")),
  );
  try {
    const dir = join(root, "migrations");
    await mkdir(dir);
    const file = join(dir, "1_init.sql");
    const sql = "CREATE TABLE t (id INT);";
    await writeFile(file, sql);
    const { verify } = await readEngineDirectoryReview(
      root,
      "sqlite",
      "3.49.1",
      "migrations",
    );
    await verify();
    await writeFile(file, sql.replace(" t ", " z "));
    await assert.rejects(verify(), /SOURCE_CHANGED/);
    await writeFile(file, sql);
    await writeFile(join(dir, "2_init.sql"), sql);
    await assert.rejects(verify(), /SOURCE_SET_CHANGED/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
