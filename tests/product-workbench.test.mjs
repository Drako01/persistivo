import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath } from "node:fs/promises";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import {
  operationActions,
  parseAction,
} from "../dist/packages/ui/src/actions.js";
import { assertOperationCoverage } from "../dist/packages/ui/src/operation-groups.js";
import { messages } from "../dist/packages/ui/src/i18n.js";
import { render } from "../dist/packages/ui/src/panel.js";
const nonce = "a".repeat(32),
  actions = [
    "statementReview",
    "gooseReview",
    "nativeState",
    "archiveRemoval",
    "bundleReview",
  ];
for (const locale of ["en", "es-AR", "pt-BR"])
  test(
    "runtime and native workbench localized and blocked under workspace trust " +
      locale,
    () => {
      assertOperationCoverage();
      const html = render(locale, { kind: "blocked" }, nonce);
      for (const a of actions) {
        assert.ok(operationActions.includes(a));
        assert.ok(messages(locale)[a]);
        assert.match(html, new RegExp('disabled data-action="' + a + '"'));
        assert.equal(parseAction({ action: a, nonce }, nonce), a);
        assert.equal(
          parseAction({ action: a, nonce, sql: "CANARY" }, nonce),
          undefined,
        );
      }
    },
  );
test("new operations use host prompts and stop on invalid session", async () => {
  const ask = async (k, v) => (k === "runtimeRunId" ? nonce : v);
  assert.deepEqual(await collectRequest("statementReview", ask, () => true), {
    action: "statementReview",
    runId: nonce,
  });
  assert.deepEqual(await collectRequest("gooseReview", ask, () => true), {
    action: "gooseReview",
    file: "goose-native-selection.json",
  });
  assert.deepEqual(await collectRequest("nativeState", ask, () => true), {
    action: "nativeState",
    file: "framework-go-migrate.json",
    ledger: "native-state.json",
  });
  assert.deepEqual(await collectRequest("archiveRemoval", ask, () => true), {
    action: "archiveRemoval",
    file: "run-journal.json",
  });
  assert.deepEqual(await collectRequest("bundleReview", ask, () => true), {
    action: "bundleReview",
    file: "bundle.json",
  });
  for (const a of actions)
    assert.equal(await collectRequest(a, ask, () => false), undefined);
});
test("Goose workflow shows only bounded metadata, never SQL or execution buttons", async () => {
  const state = await runWorkflow(await realpath("fixtures"), {
    action: "gooseReview",
    file: "goose-native-selection.json",
  });
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const html = render(locale, state, nonce);
    assert.ok(html.includes(messages(locale).upStatements));
    assert.ok(html.includes(messages(locale).downStatements));
    assert.doesNotMatch(
      html,
      /goose_example|DROP TABLE|data-action="apply"|data-action="delete"/,
    );
  }
});
