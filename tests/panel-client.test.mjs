import test from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import { panelClient } from "../dist/packages/ui/src/panel-client.js";
import { render } from "../dist/packages/ui/src/panel.js";

test("saved result filters are isolated between projects with identical result shapes", () => {
  const state = {
    kind: "product",
    result: {
      action: "engineProject",
      metrics: [["Engine", "sqlite"]],
      tables: [],
    },
  };
  const key = (scope, locale = "en") =>
    render(locale, state, "a".repeat(32), { reviewScope: scope }).match(
      /data-result-key="([^"]*)"/,
    )[1];
  assert.notEqual(key("b".repeat(64)), key("c".repeat(64)));
  assert.equal(key("b".repeat(64)), key("b".repeat(64), "es-AR"));
  assert.throws(() => key("file:///private/workspace"), /INVALID_REVIEW_SCOPE/);
});
test("client is valid JavaScript and keeps a closed nonce envelope", () => {
  const nonce = "a".repeat(32),
    source = panelClient(nonce);
  assert.doesNotThrow(() => new Script(source));
  assert.ok(source.includes('nonce:"' + nonce + '"'));
  assert.ok(source.includes("ArrowLeft"));
  assert.ok(source.includes("preventScroll:true"));
  assert.ok(!source.includes("innerHTML"));
  assert.throws(() => panelClient("bad"));
  const html = render("en", { kind: "idle" }, nonce, {
    navigation: { filter: "schema", search: "abc" },
  });
  assert.ok(html.includes('data-initial-filter="schema"'));
  assert.ok(html.includes('id="operation-status" tabindex="-1"'));
  assert.ok(html.includes('id="review-output"'));
});

test("busy renders never steal keyboard focus from native prompts", () => {
  const nonce = "a".repeat(32);
  assert.match(
    render("en", { kind: "busy" }, nonce),
    /data-operation-busy="true"/,
  );
  assert.match(
    render("en", { kind: "idle" }, nonce),
    /data-operation-busy="false"/,
  );
  assert.ok(
    panelClient(nonce).includes(
      'if(lastFocus&&main.dataset.operationBusy!=="true")',
    ),
  );
});
