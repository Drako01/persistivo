import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath } from "node:fs/promises";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { collectRequest } from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { parseAction } from "../dist/packages/ui/src/actions.js";
const root = await realpath("fixtures"),
  nonce = "a".repeat(32);
test("runtime preflight only accepts bounded draft path and no execution flag", async () => {
  assert.equal(
    (await dispatch(["runtime-preflight", root, "../unsafe.json"])).code,
    4,
  );
  assert.equal(
    (
      await dispatch([
        "runtime-preflight",
        root,
        "rehearsal-draft.json",
        "--execute",
      ])
    ).code,
    2,
  );
  assert.equal(
    (await dispatch(["runtime-qualify", root, "rehearsal-draft.json"])).code,
    2,
  );
});
test("central workflow allows only host mediated read-only probe, all locales", async () => {
  const req = await collectRequest(
    "runtimePreflight",
    async (k, v) => v,
    () => true,
  );
  assert.deepEqual(req, {
    action: "runtimePreflight",
    file: "rehearsal-draft.json",
  });
  assert.equal(
    await collectRequest(
      "runtimePreflight",
      async (k, v) => v,
      () => false,
    ),
    undefined,
  );
  assert.equal(
    parseAction({ action: "runtimePreflight", nonce, command: "run" }, nonce),
    undefined,
  );
  assert.equal(
    parseAction({ action: "runtimeQualify", nonce }, nonce),
    undefined,
  );
  const state = {
    kind: "metadata",
    metadata: {
      kind: "runtimePreflight",
      data: {
        configSha256: "b".repeat(64),
        checks: 13,
        passed: 12,
        readyForReview: false,
      },
    },
  };
  for (const [lang, label] of [
    ["en", "Local Linux Docker preflight only"],
    ["es-AR", "Preflight Docker local en Linux"],
    ["pt-BR", "Preflight Docker local no Linux"],
  ]) {
    const html = render(lang, state, nonce);
    assert.ok(html.includes(label));
    assert.match(html, /data-action="runtimePreflight"/);
    assert.doesNotMatch(html, /data-action="runtimeQualify"|docker\.sock/);
  }
});
