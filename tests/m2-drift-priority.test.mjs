import assert from "node:assert/strict";
import { test } from "node:test";
import { driftReviewPriority } from "../dist/packages/core/src/drift-priority.js";

test("drift priority is conservative and separate from observed effects", () => {
  for (const change of [
    { kind: "removed", certainty: "unknown" },
    { kind: "changed", typeTransition: "narrowing" },
    { kind: "changed", typeTransition: "mixed" },
    { kind: "changed", typeTransition: "conversion-unknown" },
    { kind: "changed", component: "foreign-key" },
    { kind: "metadata-changed", fields: ["nullable"] },
  ])
    assert.equal(driftReviewPriority(change), "high");
  assert.equal(
    driftReviewPriority({ kind: "changed", typeTransition: "widening" }),
    "medium",
  );
  assert.equal(driftReviewPriority({ kind: "added" }), "low");
});
