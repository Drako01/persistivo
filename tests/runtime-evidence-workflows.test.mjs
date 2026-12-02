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
import { createRuntimeJournal } from "../dist/packages/adapters/src/runtime-journal-store.js";
import { persistRuntimeEvidence } from "../dist/packages/adapters/src/runtime-evidence-store.js";
import { qualifyRuntime } from "../dist/packages/adapters/src/runtime-qualification.js";
import { config, digest, mockDocker } from "./runtime-test-fixtures.mjs";
const nonce = "a".repeat(32);
test("runtime evidence CLI and control center share read-only workflows across locales", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-runtime-evidence-ui-")),
  );
  try {
    const j = await createRuntimeJournal(root),
      m = mockDocker();
    await persistRuntimeEvidence(
      root,
      j.runId,
      await qualifyRuntime(
        m.run,
        config,
        digest,
        m.approve,
        m.guard,
        undefined,
        j.append,
      ),
    );
    for (const format of ["json", "markdown", "junit"]) {
      const r = await dispatch(["runtime-evidence", root, j.runId, format]);
      assert.equal(r.code, 4);
      assert.ok(r.stdout.length > 100);
    }
    assert.equal(
      (await dispatch(["runtime-evidence", root, j.runId, "sql"])).code,
      2,
    );
    assert.equal((await dispatch(["runtime-history", root, "all"])).code, 4);
    assert.equal((await dispatch(["runtime-history", root, "delete"])).code, 2);
    assert.equal(
      (await dispatch(["runtime-compare", root, j.runId, j.runId])).code,
      4,
    );
    for (const action of [
      "runtimeEvidence",
      "runtimeHistory",
      "runtimeCompare",
    ]) {
      const req = await collectRequest(
          action,
          async () => j.runId,
          () => true,
        ),
        state = await runWorkflow(root, req);
      for (const locale of ["en", "es-AR", "pt-BR"]) {
        const html = render(locale, state, nonce);
        assert.ok(html.includes('data-action="' + action + '"'));
        assert.doesNotMatch(
          html,
          /data-action="restore"|data-action="cleanup"/,
        );
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
