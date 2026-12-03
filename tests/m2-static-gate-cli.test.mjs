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
      assert.ok(
        review.riskFindings.some((finding) => finding.severity === "high"),
      );
      for (const finding of review.riskFindings) {
        assert.ok(review.baseline.findings.includes(finding.key));
        assert.match(finding.sourceHash, /^[a-f0-9]{64}$/);
        assert.equal(finding.ordinal, 1);
        assert.equal(finding.evidence, "STATIC_RISK");
        assert.ok(finding.checks.length > 0);
        assert.ok(finding.alternatives.length > 0);
      }
      assert.deepEqual(review.dependencies.nodes, [1]);
      assert.doesNotMatch(strict.stdout, /1_init\.sql|CREATE INDEX/);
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
      // An active exception accepted in an earlier baseline must not become
      // permanent grandfathering after expiry, even with identical SQL.
      const { report: directory } = await readEngineDirectoryReview(
        root,
        engine,
        version,
        "migrations",
      );
      const f = directory.migrations[0].findings.find(
        (item) => item.waivable && item.severity === "high",
      );
      assert.ok(f);
      const waiver = {
        ruleId: f.id,
        ruleVersion: f.ruleVersion,
        sourceHash: f.sourceHash,
        start: f.span.start,
        end: f.span.end,
        owner: "fixture-owner",
        reason: "fixture-only exception",
        expiresAt: "9999-12-31T23:59:59.999Z",
      };
      const activePolicy = {
        ...policy,
        policy: { ...policy.policy, waivers: [waiver] },
      };
      await writeFile(join(root, "policy.json"), JSON.stringify(activePolicy));
      const accepted = await dispatch(args);
      assert.equal(accepted.code, 0);
      const acceptedBaseline = JSON.parse(accepted.stdout).baseline;
      assert.equal(acceptedBaseline.waivedFindings.length, 1);
      const expiredPolicy = {
        ...activePolicy,
        baseline: acceptedBaseline,
        policy: {
          ...activePolicy.policy,
          waivers: [{ ...waiver, expiresAt: "2021-01-01T00:00:00.000Z" }],
        },
      };
      await writeFile(join(root, "policy.json"), JSON.stringify(expiredPolicy));
      const expired = await dispatch(args);
      assert.equal(expired.code, 1);
      assert.ok(
        JSON.parse(expired.stdout).reasons.includes("WAIVER_NO_LONGER_ACTIVE"),
      );
      await writeFile(join(root, "policy.json"), JSON.stringify(policy));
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

for (const [engine, version] of [
  ["postgresql", "16.16"],
  ["mysql", "8.4.4"],
  ["mariadb", "11.4.5"],
  ["sqlite", "3.49.1"],
])
  test(
    "duplicate live definitions cannot pass static CLI gate: " + engine,
    async () => {
      const root = await realpath(
        await mkdtemp(join(tmpdir(), "persistivo-m2-duplicate-")),
      );
      try {
        await mkdir(join(root, "migrations"));
        await writeFile(
          join(root, "engine.json"),
          JSON.stringify({
            schemaVersion: 1,
            engine,
            version,
            directory: "migrations",
            mode: "offline",
          }),
        );
        for (const file of ["1_init.sql", "2_duplicate.sql"])
          await writeFile(
            join(root, "migrations", file),
            "CREATE TABLE t (id INT);",
          );
        const result = await dispatch([
          "engine-static-gate",
          root,
          "engine.json",
        ]);
        assert.notEqual(result.code, 0);
        const gate = JSON.parse(result.stdout);
        assert.ok(gate.reasons.includes("INCOMPLETE_ANALYSIS"));
        assert.equal(gate.baseline.complete, false);
        assert.equal(gate.executable, false);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
