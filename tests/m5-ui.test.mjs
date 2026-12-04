import test from "node:test";
import assert from "node:assert/strict";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
test("M5 comparison renders only validated fields in three locales", () => {
  const input = {
    kind: "m5-comparison",
    baselineSha256: "a".repeat(64),
    currentSha256: "b".repeat(64),
    comparable: true,
    rows: [
      {
        identitySha256: "c".repeat(64),
        before: "PASS",
        after: "FAIL",
        change: "introduced",
      },
      {
        identitySha256: "CANARY_SECRET",
        before: "CANARY_SECRET",
        after: "FAIL",
        change: "CANARY_SECRET",
      },
    ],
    reasons: ["CANARY_SECRET"],
  };
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const r = projectProductResult(locale, "relationalCompare", input);
    assert.ok(JSON.stringify(r).includes("introduced"));
    assert.ok(!JSON.stringify(r).includes("CANARY_SECRET"));
    assert.ok(JSON.stringify(r).includes("INCONCLUSIVE"));
  }
});
