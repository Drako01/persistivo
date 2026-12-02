import assert from "node:assert/strict";
import { test } from "node:test";
import { collectRequest } from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
import {
  operationActions,
  parseAction,
} from "../dist/packages/ui/src/actions.js";
import { messages } from "../dist/packages/ui/src/i18n.js";
const nonce = "a".repeat(32);
for (const locale of ["en", "es-AR", "pt-BR"])
  test("native workbench actions localized and trust guarded " + locale, () => {
    const html = render(locale, { kind: "blocked" }, nonce);
    for (const a of [
      "nativeManifest",
      "nativeLedger",
      "projectReview",
      "retentionReview",
    ]) {
      assert.ok(operationActions.includes(a));
      assert.ok(messages(locale)[a]);
      assert.match(html, new RegExp('disabled data-action="' + a + '"'));
      assert.equal(parseAction({ action: a, nonce }, nonce), a);
      assert.equal(
        parseAction({ action: a, nonce, file: "../escape" }, nonce),
        undefined,
      );
    }
  });
test("new actions collect explicit host prompts and cancel stale selections", async () => {
  const ask = async (k, v) => (k === "projectId" ? "base" : v);
  assert.deepEqual(await collectRequest("nativeManifest", ask, () => true), {
    action: "nativeManifest",
    file: "native-selection.json",
  });
  assert.deepEqual(await collectRequest("projectReview", ask, () => true), {
    action: "projectReview",
    file: "project-index.json",
    id: "base",
  });
  assert.deepEqual(await collectRequest("retentionReview", ask, () => true), {
    action: "retentionReview",
    file: "retention.json",
  });
  assert.deepEqual(await collectRequest("nativeLedger", ask, () => true), {
    action: "nativeLedger",
    file: "framework-flyway.json",
    ledger: "native-ledger.json",
  });
  for (const a of [
    "nativeManifest",
    "nativeLedger",
    "projectReview",
    "retentionReview",
  ])
    assert.equal(await collectRequest(a, ask, () => false), undefined);
});
