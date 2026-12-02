import assert from "node:assert/strict";
import { test } from "node:test";
import { Session } from "../dist/packages/extension/src/session.js";
import { parseAction, isPreview } from "../dist/packages/ui/src/actions.js";
test("session rejects concurrent operations", () => {
  const s = new Session(),
    a = s.begin();
  assert.ok(a);
  assert.equal(s.begin(), undefined);
  assert.ok(s.bind(a, "project-a"));
  assert.equal(s.project(), "project-a");
  assert.ok(s.finish(a));
});
test("stale completion cannot invalidate or bind a newer project", () => {
  const s = new Session(),
    a = s.begin();
  s.bind(a, "a");
  s.invalidate();
  const b = s.begin();
  s.bind(b, "b");
  assert.equal(s.isCurrent(a), false);
  assert.equal(s.bind(a, "old"), false);
  assert.equal(s.finish(a), false);
  assert.equal(s.project(), "b");
  assert.ok(s.isCurrent(b));
  assert.ok(s.finish(b));
});
test("capability cannot be forged by matching generation", () => {
  const s = new Session(),
    a = s.begin();
  assert.equal(s.isCurrent({ ...a }), false);
  assert.equal(s.bind({ ...a }, "x"), false);
});
test("webview actions allow only exact nonce and action", () => {
  const nonce = "a".repeat(32);
  for (const action of [
    "analyze",
    "configured",
    "catalog",
    "compare",
    "ledger",
    "previewJson",
    "previewMarkdown",
    "previewJUnit",
  ])
    assert.equal(parseAction({ action, nonce }, nonce), action);
  for (const value of [
    { action: "execute", nonce },
    { action: "catalog", nonce, path: "outside" },
    { action: "previewJson", nonce: "old" },
    null,
    [],
    Object.create({ action: "analyze", nonce }),
  ])
    assert.equal(parseAction(value, nonce), undefined);
  assert.equal(
    parseAction({ action: "analyze", nonce: "bad" }, "bad"),
    undefined,
  );
  assert.equal(isPreview("previewJson"), true);
  assert.equal(isPreview("catalog"), false);
});
