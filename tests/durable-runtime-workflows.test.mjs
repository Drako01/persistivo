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
import { parseAction } from "../dist/packages/ui/src/actions.js";
import { createRuntimeJournal } from "../dist/packages/adapters/src/runtime-journal-store.js";
const root = await realpath("fixtures"),
  nonce = "a".repeat(32);
test("CLI manifest stays blocked and rejects missing or traversing config", async () => {
  const r = await dispatch([
    "execution-manifest",
    root,
    "persistivo.json",
    "rehearsal-draft.json",
  ]);
  assert.equal(r.code, 4);
  assert.equal(JSON.parse(r.stdout).manifest.executable, false);
  assert.equal(
    (await dispatch(["execution-manifest", root, "persistivo.json"])).code,
    2,
  );
  assert.equal(
    (
      await dispatch([
        "execution-manifest",
        root,
        "../outside.json",
        "rehearsal-draft.json",
      ])
    ).code,
    4,
  );
});
test("host-mediated manifest workflow rendered in all three locales", async () => {
  const req = await collectRequest(
    "executionManifest",
    async (k, v) => v,
    () => true,
  );
  assert.deepEqual(req, {
    action: "executionManifest",
    config: "persistivo.json",
    draft: "rehearsal-draft.json",
  });
  const state = await runWorkflow(root, req);
  for (const [locale, notice] of [
    ["en", "Offline manifest"],
    ["es-AR", "Manifiesto offline"],
    ["pt-BR", "Manifesto offline"],
  ]) {
    const html = render(locale, state, nonce);
    assert.ok(html.includes(notice));
    assert.match(html, /data-action="executionManifest"/);
    assert.doesNotMatch(html, /data-action="apply"/);
  }
});
test("runtime journal review is read-only and no forged action can resume or clean", async () => {
  const dir = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-runtime-review-")),
  );
  try {
    const j = await createRuntimeJournal(dir);
    await j.append({
      phase: "preflight",
      at: "2026-12-01T20:00:00.000Z",
      configSha256: "b".repeat(64),
      planSha256: null,
      executionSha256: null,
      targetSha256: null,
      result: null,
      cleanup: null,
    });
    const r = await dispatch(["runtime-journal", dir, j.runId]);
    assert.equal(r.code, 4);
    assert.equal(JSON.parse(r.stdout).interrupted, true);
    const req = await collectRequest(
      "runtimeJournal",
      async () => j.runId,
      () => true,
    );
    assert.deepEqual(req, { action: "runtimeJournal", runId: j.runId });
    const state = await runWorkflow(dir, req);
    for (const locale of ["en", "es-AR", "pt-BR"])
      assert.match(
        render(locale, state, nonce),
        /data-action="runtimeJournal"/,
      );
    for (const action of ["resume", "cleanup", "runtimeQualify"])
      assert.equal(parseAction({ action, nonce }, nonce), undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
