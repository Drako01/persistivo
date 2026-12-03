import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileRelationalPlan } from "../dist/packages/core/src/relational-plan.js";
import { hash } from "../dist/packages/adapters/src/runtime-preflight.js";
import { relationalTraceTargets } from "../dist/packages/adapters/src/relational-trace-targets.js";
import { readFindingSource } from "../dist/packages/adapters/src/finding-source.js";

test("relational source navigation verifies exact bytes, compiled statement and actual JSON location", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-trace-"));
  try {
    const input = {
      schemaVersion: 1,
      engine: "sqlite",
      version: "3.49.1",
      fixture: {
        schemaVersion: 1,
        seed: 1,
        rows: 8,
        clock: "2026-01-01T00:00:00.000Z",
        profile: "commerce",
      },
      setup: [],
      up: [
        {
          kind: "create-index",
          table: "m3_orders",
          index: "ix",
          columns: ["reference"],
          unique: true,
        },
      ],
      down: [],
      forward: [],
      beforeChecks: [],
      afterChecks: [],
    };
    const text = JSON.stringify(input, null, 2),
      plan = compileRelationalPlan(input),
      sourceSha256 = hash(text);
    await writeFile(join(root, "plan.json"), text);
    const trace = (stage, pointer, statement) => ({
      stage,
      sourceRef: { pointer, sourceSha256 },
      statementSha256: hash(statement),
    });
    const steps = [
      trace("setup", "/fixture/generated/0", plan.setup[0].sql),
      trace("up", "/up/0", plan.up[0].sql),
      trace("up", "/up/0", "tampered"),
    ];
    const targets = await relationalTraceTargets(root, "plan.json", steps);
    assert.ok(targets[0] && targets[1]);
    assert.equal(targets[2], null);
    const source = await readFindingSource(root, targets[1]);
    assert.equal(
      source.text.split("\n")[source.line - 1][source.column - 1],
      "{",
    );
    await writeFile(join(root, "plan.json"), text + "\n");
    assert.deepEqual(await relationalTraceTargets(root, "plan.json", steps), [
      null,
      null,
      null,
    ]);
    await assert.rejects(readFindingSource(root, targets[1]));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
