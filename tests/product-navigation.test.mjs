import test from "node:test";
import assert from "node:assert/strict";
import { operationActions } from "../dist/packages/ui/src/actions.js";
import {
  views,
  actionView,
  viewLabel,
  viewDescription,
  navigationCopy,
} from "../dist/packages/ui/src/product-navigation.js";
import { render } from "../dist/packages/ui/src/panel.js";

test("every operation maps to a known product section", () => {
  for (const action of operationActions)
    assert.ok(views.includes(actionView(action)), action);
  for (const view of views)
    assert.ok(
      operationActions.some((action) => actionView(action) === view),
      view,
    );
});
for (const locale of ["en", "es-AR", "pt-BR"]) {
  test("localized navigation and filtering contract " + locale, () => {
    const html = render(locale, { kind: "idle" }, "a".repeat(32));
    for (const view of views) {
      assert.ok(viewLabel(locale, view));
      assert.ok(viewDescription(locale, view));
      assert.ok(html.includes(viewDescription(locale, view)));
      assert.ok(html.includes('data-filter="' + view + '"'), view);
    }
    for (const action of operationActions)
      assert.ok(
        html.includes(
          'data-view="' + actionView(action) + '" data-action="' + action + '"',
        ),
        action,
      );
    assert.ok(html.includes('id="operation-search"'));
    assert.ok(html.includes(navigationCopy(locale).search));
    assert.ok(html.includes('aria-pressed="true"'));
    assert.ok(html.includes("default-src 'none'"));
  });
}

test("navigation state is restored from the host without accepting forged commands", async () => {
  const { parseNavigationMessage } = await import(
    "../dist/packages/ui/src/product-controls.js"
  );
  const nonce = "b".repeat(32),
    msg = {
      action: "rememberNavigation",
      nonce,
      filter: "schema",
      search: "<script>",
    };
  assert.deepEqual(parseNavigationMessage(msg, nonce), {
    filter: "schema",
    search: "<script>",
  });
  assert.equal(
    parseNavigationMessage({ ...msg, path: "/outside" }, nonce),
    undefined,
  );
  assert.equal(
    parseNavigationMessage({ ...msg, filter: "execute" }, nonce),
    undefined,
  );
  assert.equal(
    parseNavigationMessage({ ...msg, search: "x".repeat(121) }, nonce),
    undefined,
  );
  const html = render("en", { kind: "idle" }, nonce, {
    navigation: { filter: "schema", search: "<script>" },
  });
  assert.ok(html.includes('data-initial-filter="schema"'));
  assert.ok(html.includes('data-initial-search="&lt;script&gt;"'));
});

test("saved review focus and filters are scoped to exact result content", () => {
  const nonce = "c".repeat(32);
  const state = (value) => ({
    kind: "product",
    result: {
      action: "enterpriseReview",
      metrics: [["Policy", value]],
      tables: [],
    },
  });
  const project = "1".repeat(64);
  const key = (value, scope = project) =>
    render("en", state(value), nonce, { reviewScope: scope }).match(
      /data-result-key="([^"]+)"/,
    )[1];
  assert.equal(key("first"), key("first"));
  assert.notEqual(key("first"), key("second"));
  assert.notEqual(key("first"), key("first", "2".repeat(64)));
  assert.throws(() => key("first", "project"), /INVALID_REVIEW_SCOPE/);
  assert.match(key("first"), /^1{64}:[a-f0-9]{64}$/);
  assert.ok(
    render("en", state("second"), nonce).includes(
      "if(saved.resultKey!==main.dataset.resultKey",
    ),
  );
});
