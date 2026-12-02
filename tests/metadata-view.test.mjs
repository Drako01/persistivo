import assert from "node:assert/strict";
import { test } from "node:test";
import { operationActions } from "../dist/packages/ui/src/actions.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { presentMetadata } from "../dist/packages/ui/src/metadata-view.js";
const nonce = "a".repeat(32);
test("metadata view uses fixed projection and never displays arbitrary values", () => {
  const metadata = {
    kind: "ledger",
    data: {
      ledgerSha256: "SECRET_CANARY",
      counts: { CHECKSUM_CHANGED: 2, SECRET_CANARY: 9 },
      verdict: "INCONCLUSIVE",
      writes: false,
    },
  };
  const rows = presentMetadata(metadata);
  assert.equal(rows.find((r) => r.label === "checksumChanged").value, 2);
  for (const lang of ["en", "es-AR", "pt-BR"]) {
    const html = render(lang, { kind: "metadata", metadata }, nonce);
    assert.ok(!html.includes("SECRET_CANARY"));
    assert.ok(html.includes('data-action="catalog"'));
    assert.ok(!html.includes('data-action="previewJson"'));
  }
});
test("all operation actions disabled while untrusted or busy", () => {
  for (const kind of ["blocked", "busy", "noFolder"]) {
    const html = render("en", { kind }, nonce);
    assert.equal(
      (html.match(/type="button" disabled data-action=/g) ?? []).length,
      operationActions.length,
    );
    for (const action of operationActions)
      assert.ok(
        html.includes(`type="button" disabled data-action="${action}"`),
        action,
      );
  }
});
test("schema metadata renders unknown rather than removed", () => {
  const metadata = {
    kind: "compare",
    data: {
      beforeSha256: "a".repeat(64),
      afterSha256: "b".repeat(64),
      comparable: false,
      counts: { "metadata-changed": 0, "only-before": 2, "only-after": 0 },
    },
  };
  const html = render("en", { kind: "metadata", metadata }, nonce);
  assert.match(html, /Only in before metadata \(unknown\)/);
  assert.match(html, /Comparable scope and version/);
});
