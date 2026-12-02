import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { createIndependentJournal } from "../dist/packages/adapters/src/independent-journal-store.js";
import { qualifyIndependentRecovery } from "../dist/packages/adapters/src/independent-recovery.js";
import { config, digest } from "./runtime-test-fixtures.mjs";
import { independentMock } from "./independent-runtime-fixtures.mjs";
const root = await realpath("fixtures"),
  nonce = "a".repeat(32);
test("independent plan is deterministic, bounded, redacted and blocked", async () => {
  const args = ["independent-plan", root, "rehearsal-draft.json"],
    a = await dispatch(args),
    b = await dispatch(args);
  assert.equal(a.code, 4);
  assert.equal(a.stdout, b.stdout);
  const plan = JSON.parse(a.stdout);
  assert.equal(plan.targets, 2);
  assert.equal(plan.executable, false);
  assert.equal(plan.perTarget.memoryMiB, 256);
  assert.doesNotMatch(a.stdout, /CREATE TABLE|pg_dump|persistivo_fixture/);
  assert.equal(
    (await dispatch(["independent-plan", root, "../outside.json"])).code,
    4,
  );
  const req = await collectRequest(
    "independentPlan",
    async (k, v) => v,
    () => true,
  );
  assert.deepEqual(req, {
    action: "independentPlan",
    file: "rehearsal-draft.json",
  });
  const state = await runWorkflow(root, req);
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.match(render(locale, state, nonce), /data-action="independentPlan"/);
});
test("independent review exposes residual risk and no restore action in all locales", async () => {
  const dir = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-independent-ui-")),
  );
  try {
    const j = await createIndependentJournal(dir),
      m = independentMock({ unknownCreate: "destination" });
    await qualifyIndependentRecovery(
      m.run,
      config,
      digest,
      m.approve,
      m.guard,
      j.append,
    );
    const r = await dispatch(["independent-review", dir, j.runId]);
    assert.equal(r.code, 4);
    assert.equal(JSON.parse(r.stdout).destinationResidual, true);
    assert.equal(
      (await dispatch(["independent-review", dir, "../escape"])).code,
      4,
    );
    const req = await collectRequest(
      "independentReview",
      async () => j.runId,
      () => true,
    );
    const state = await runWorkflow(dir, req);
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const html = render(locale, state, nonce);
      assert.match(html, /data-action="independentReview"/);
      assert.doesNotMatch(
        html,
        /data-action="restore"|data-action="cleanup"|data-action="resume"/,
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
