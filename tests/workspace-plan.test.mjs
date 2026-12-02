import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  buildWorkspacePlan,
  workspacePlanSummary,
} from "../dist/packages/adapters/src/workspace-plan.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
async function fixture(fn) {
  const d = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-workspace-plan-")),
  );
  try {
    await mkdir(join(d, "migrations"));
    await writeFile(
      join(d, "persistivo.json"),
      JSON.stringify({
        schemaVersion: 1,
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
        mode: "offline",
      }),
    );
    await writeFile(
      join(d, "migrations", "001_private_canary.sql"),
      "CREATE TABLE private_canary (id integer PRIMARY KEY);\n",
    );
    await fn(d);
  } finally {
    await rm(d, { recursive: true, force: true });
  }
}
test("workspace plan binds original bytes and compiled SQL separately without exposing identifiers in summary", async () =>
  fixture(async (d) => {
    const a = await buildWorkspacePlan(d, "persistivo.json"),
      b = await buildWorkspacePlan(d, "persistivo.json");
    assert.deepEqual(a, b);
    assert.equal(a.steps.length, 3);
    assert.equal(a.steps[0].sql, "BEGIN");
    assert.equal(a.steps.at(-1).sql, "COMMIT");
    assert.notEqual(a.steps[1].statementSha256, a.steps[1].compiledSha256);
    const summary = await workspacePlanSummary(d, "persistivo.json");
    assert.equal(summary.executable, false);
    const cli = await dispatch(["workspace-plan", d, "persistivo.json"]);
    assert.equal(cli.code, 4);
    assert.deepEqual(JSON.parse(cli.stdout), summary);
    assert.doesNotMatch(cli.stdout, /private_canary|CREATE TABLE/);
    await writeFile(
      join(d, "migrations", "001_private_canary.sql"),
      "CREATE TABLE private_canary (id integer PRIMARY KEY); -- changed\n",
    );
    assert.notEqual(
      (await buildWorkspacePlan(d, "persistivo.json")).planSha256,
      a.planSha256,
    );
  }));
test("workspace plan rejects gaps, unsupported SQL and dependency errors", async () =>
  fixture(async (d) => {
    const p = join(d, "migrations", "003_next.sql");
    await writeFile(p, "ALTER TABLE private_canary ADD COLUMN active boolean;");
    await assert.rejects(buildWorkspacePlan(d, "persistivo.json"), /ORDER/);
    await rm(p);
    await writeFile(
      join(d, "migrations", "002_next.sql"),
      "CREATE EXTENSION dblink;",
    );
    await assert.rejects(buildWorkspacePlan(d, "persistivo.json"));
  }));
