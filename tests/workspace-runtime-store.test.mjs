import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  mkdir,
  writeFile,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runtimePhases } from "../dist/packages/core/src/runtime-journal.js";
import { createRuntimeJournal } from "../dist/packages/adapters/src/runtime-journal-store.js";
import { buildWorkspacePlan } from "../dist/packages/adapters/src/workspace-plan.js";
import {
  bindWorkspaceRuntime,
  reviewBoundWorkspace,
} from "../dist/packages/adapters/src/workspace-runtime-store.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const hash = (c) => c.repeat(64);
test("workspace binding persists exact parent target, approval and plan; terminal cleanup remains independent", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-workspace-binding-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "persistivo.json"),
      JSON.stringify({
        schemaVersion: 1,
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
        mode: "offline",
      }),
    );
    await writeFile(
      join(root, "migrations", "001_create.sql"),
      "CREATE TABLE private_canary (id integer PRIMARY KEY);",
    );
    const plan = await buildWorkspacePlan(root, "persistivo.json"),
      p = await createRuntimeJournal(root);
    const cfg = hash("a"),
      provision = hash("b"),
      target = hash("c"),
      execution = hash("d"),
      phases = runtimePhases;
    const append = async (phase) => {
      const i = phases.indexOf(phase);
      await p.append({
        phase,
        at: "2026-12-01T00:00:00.000Z",
        configSha256: cfg,
        planSha256: i >= phases.indexOf("create") ? provision : null,
        targetSha256: i >= phases.indexOf("inspect-created") ? target : null,
        executionSha256: i >= phases.indexOf("start") ? execution : null,
        result: phase === "terminal" ? "PASS" : null,
        cleanup: phase === "terminal" ? "CLEANED" : null,
      });
    };
    for (const phase of phases.slice(0, phases.indexOf("backup-verify") + 1))
      await append(phase);
    const binding = {
      planSha256: plan.planSha256,
      targetSha256: target,
      executionSha256: execution,
      configSha256: cfg,
    };
    await assert.rejects(
      bindWorkspaceRuntime(root, p.runId, plan, {
        ...binding,
        targetSha256: hash("e"),
      }),
      /PARENT_MISMATCH/,
    );
    const j = await bindWorkspaceRuntime(root, p.runId, plan, binding),
      s = plan.steps[0];
    const base = { ordinal: s.ordinal, compiledSha256: s.compiledSha256 };
    await j.append({ ...base, phase: "intent", result: null, sqlState: null });
    let review = await reviewBoundWorkspace(root, plan, j.runId);
    assert.equal(review.parentMatched, true);
    assert.equal(review.parentClean, false);
    assert.equal(review.pending, true);
    await j.append({
      ...base,
      phase: "observed",
      result: "OK",
      sqlState: null,
    });
    for (const step of plan.steps.slice(1)) {
      const b = { ordinal: step.ordinal, compiledSha256: step.compiledSha256 };
      await j.append({ ...b, phase: "intent", result: null, sqlState: null });
      await j.append({ ...b, phase: "observed", result: "OK", sqlState: null });
    }
    for (const phase of phases.slice(phases.indexOf("completed")))
      await append(phase);
    review = await reviewBoundWorkspace(root, plan, j.runId);
    assert.equal(review.parentClean, true);
    assert.equal(review.claimedResult, "PASS");
    assert.equal(review.executable, false);
    const cli = await dispatch([
      "workspace-bound-review",
      root,
      "persistivo.json",
      j.runId,
    ]);
    assert.equal(cli.code, 4);
    assert.equal(JSON.parse(cli.stdout).parentClean, true);
    assert.doesNotMatch(cli.stdout, /private_canary/);
    const raw = await readFile(
      join(root, "workspace-binding-" + j.runId + ".json"),
      "utf8",
    );
    assert.doesNotMatch(raw, /private_canary|CREATE TABLE/);
    await assert.rejects(
      bindWorkspaceRuntime(root, p.runId, plan, binding),
      /PARENT_MISMATCH/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
