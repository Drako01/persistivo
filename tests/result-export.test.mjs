import test from "node:test";
import assert from "node:assert/strict";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import {
  exportProductResult,
  exportCopy,
} from "../dist/packages/ui/src/result-export.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { parseProductControl } from "../dist/packages/ui/src/product-controls.js";
test("summary export contains only the bounded display projection and is not release authority", () => {
  const r = projectProductResult("en", "relationalPlan", {
    plan: {
      engine: "sqlite",
      version: "3.49.1",
      up: [{ sql: "SECRET_CANARY", durability: "transactional" }],
    },
  });
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const json = exportProductResult(r, locale, "json"),
      data = JSON.parse(json.content);
    assert.equal(data.executable, false);
    assert.equal(data.release, "INCONCLUSIVE");
    assert.equal(data.kind, "product-display-summary");
    assert.ok(!json.content.includes("SECRET_CANARY"));
    const markdown = exportProductResult(r, locale, "markdown");
    assert.ok(markdown.content.includes(exportCopy[locale].notice));
    assert.ok(!markdown.content.includes("SECRET_CANARY"));
    const html = render(locale, { kind: "product", result: r }, "a".repeat(32));
    assert.ok(html.includes('data-action="exportProduct"'));
    assert.ok(html.includes('id="result-search"'));
  }
  const nonce = "a".repeat(32);
  assert.equal(
    parseProductControl({ action: "exportProduct", nonce }, nonce),
    "exportProduct",
  );
  assert.equal(
    parseProductControl(
      { action: "exportProduct", nonce, path: "outside" },
      nonce,
    ),
    undefined,
  );
});
test("markdown projection escapes table delimiters and markup", () => {
  const r = {
    action: "engineAnalyze",
    metrics: [["field", "<script>|x"]],
    tables: [],
  };
  const doc = exportProductResult(r, "en", "markdown");
  assert.ok(doc.content.includes("&lt;script&gt;\\|x"));
  assert.ok(!doc.content.includes("<script>"));
});
