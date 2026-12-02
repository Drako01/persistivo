import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath } from "node:fs/promises";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import { previewEvidence } from "../dist/packages/extension/src/preview.js";
const root = await realpath("fixtures");
test("all workflow prompts use host-provided input", async () => {
  const ask = async (key, value) => value;
  assert.deepEqual(await collectRequest("configured", ask, () => true), {
    action: "configured",
    config: "persistivo.json",
  });
  assert.deepEqual(await collectRequest("compare", ask, () => true), {
    action: "compare",
    before: "before.json",
    after: "after.json",
  });
  assert.deepEqual(await collectRequest("ledger", ask, () => true), {
    action: "ledger",
    config: "persistivo.json",
    file: "ledger.json",
  });
});
test("cancelled or stale prompts stop before further input", async () => {
  let count = 0,
    valid = true;
  const r = await collectRequest(
    "compare",
    async () => {
      count++;
      valid = false;
      return "a.json";
    },
    () => valid,
  );
  assert.equal(r, undefined);
  assert.equal(count, 1);
  assert.equal(
    await collectRequest(
      "configured",
      async () => undefined,
      () => true,
    ),
    undefined,
  );
});
test("configured analysis retains config digest and evidence", async () => {
  const s = await runWorkflow(root, {
    action: "configured",
    config: "persistivo.json",
  });
  assert.equal(s.kind, "result");
  assert.match(s.configSha256, /^[a-f0-9]{64}$/);
  assert.equal(s.report.migrations.length, 2);
  for (const action of ["previewJson", "previewMarkdown", "previewJUnit"]) {
    const result = previewEvidence(action, s.report);
    assert.match(result.content, /INCONCLUSIVE/);
    assert.ok(!result.content.includes(".sql"));
  }
});
test("catalog and compare workflows share CLI adapters", async () => {
  const c = await runWorkflow(root, {
    action: "catalog",
    file: "catalog-before.json",
  });
  const d = await runWorkflow(root, {
    action: "compare",
    before: "catalog-before.json",
    after: "catalog-after.json",
  });
  assert.equal(c.metadata.data.tables, 1);
  assert.equal(d.metadata.data.counts["only-after"], 1);
  assert.equal(d.metadata.data.verdict, "INCONCLUSIVE");
});
test("ledger workflow never writes", async () => {
  const l = await runWorkflow(root, {
    action: "ledger",
    config: "persistivo.json",
    file: "ledger.json",
  });
  assert.equal(l.metadata.data.counts.NOT_LISTED_AS_APPLIED, 2);
  assert.equal(l.metadata.data.writes, false);
});
test("untrusted paths are rejected by workflow adapter", async () => {
  await assert.rejects(
    runWorkflow(root, { action: "catalog", file: "../outside.json" }),
    /INVALID_JSON_NAME/,
  );
});

test("request collection accepts VS Code-style thenables without Promise methods", async () => {
  const ask = (key, value) => ({ then: (resolve) => resolve(value) });
  assert.deepEqual(await collectRequest("configured", ask, () => true), {
    action: "configured",
    config: "persistivo.json",
  });
  assert.equal(
    await collectRequest(
      "configured",
      () => ({ then: (resolve) => resolve(undefined) }),
      () => true,
    ),
    undefined,
  );
});
