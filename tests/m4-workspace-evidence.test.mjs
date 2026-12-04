import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readLocalJson } from "../dist/packages/adapters/src/local-file.js";
import { publishRuntimeArtifact } from "../dist/packages/adapters/src/runtime-journal-store.js";
import {
  persistM4WorkspaceCheck,
  reviewM4WorkspaceChecks,
} from "../dist/packages/adapters/src/m4-workspace-evidence.js";
import { checkpointRunner } from "../dist/packages/adapters/src/m4-checkpoint-runner.js";
import { hash } from "../dist/packages/adapters/src/runtime-preflight.js";

test("M4 long checkpoint names round-trip without widening generic JSON names", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-m4-check-name-"),
  );
  try {
    for (const id of ["m4_idempotence_backfill", "a".repeat(64)]) {
      for (const phase of ["intent", "observed"]) {
        const name =
          "m4-workspace-check-" +
          "a".repeat(32) +
          "-" +
          id +
          "-" +
          phase +
          ".json";
        const bytes = '{"value":1}\n';
        assert.ok(name.length - 5 > 80);
        assert.equal(
          await publishRuntimeArtifact(root, name, bytes),
          hash(bytes),
        );
        assert.equal((await readLocalJson(root, name)).bytes.toString(), bytes);
        await assert.rejects(publishRuntimeArtifact(root, name, '{"value":2}'));
        assert.equal((await readLocalJson(root, name)).value.value, 1);
      }
    }
    for (const name of [
      "a".repeat(81) + ".json",
      "m4-workspace-check-" +
        "a".repeat(32) +
        "-" +
        "a".repeat(65) +
        "-observed.json",
      "m4-workspace-check-" +
        "a".repeat(32) +
        "-" +
        "a".repeat(64) +
        "-other.json",
    ]) {
      await writeFile(join(root, name), "{}");
      await assert.rejects(readLocalJson(root, name), /INVALID_JSON_NAME/);
    }
    await assert.rejects(
      readLocalJson(root, "../unsafe.json"),
      /INVALID_JSON_NAME/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("M4 PostgreSQL checkpoint sink persists and reviews the generated idempotence comparison", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-m4-checkpoint-"),
  );
  const binding = {
    runId: "a".repeat(32),
    planSha256: "b".repeat(64),
    targetSha256: "c".repeat(64),
  };
  const policy = {
    checkpoints: [
      { id: "coexist", stage: "up", after: 0, checks: [] },
      {
        id: "backfill",
        stage: "up",
        after: 1,
        checks: [],
        comparison: {
          id: "m4_idempotence_backfill",
          baseline: "coexist",
          expected: 0,
        },
      },
    ],
  };
  const plan = {
    planSha256: binding.planSha256,
    manifest: { stage: "up" },
    m4: policy,
    checkpointOrdinals: [
      { after: 0, ordinal: 0 },
      { after: 1, ordinal: 1 },
    ],
    operations: [{}],
    steps: [{}],
  };
  try {
    const record = {
      runId: binding.runId,
      planSha256: binding.planSha256,
      seq: 2,
      event: { ordinal: 1, phase: "observed", result: "OK" },
    };
    await publishRuntimeArtifact(
      root,
      "workspace-" + binding.runId + "-002.json",
      JSON.stringify(record) + "\n",
    );
    const observations = [];
    const runner = checkpointRunner({
      policy,
      stage: "up",
      targetSha256: binding.targetSha256,
      active: async () => {},
      append: (event) => persistM4WorkspaceCheck(root, binding, event, plan),
      metric: async () => assert.fail("No metric in this comparison fixture"),
      snapshot: () => "d".repeat(64),
      observations,
    });
    await runner.checkpoint(0);
    await runner.checkpoint(1);
    const expected = [
      { id: "m4_idempotence_backfill", expected: 0, actual: 0, result: "PASS" },
    ];
    assert.deepEqual(observations, expected);
    assert.deepEqual(
      await reviewM4WorkspaceChecks(root, binding, plan),
      expected,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
