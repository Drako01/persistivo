import { test } from "node:test";
import assert from "node:assert/strict";
import {
  runtimeProductDetails,
  runtimeDetailCopy,
} from "../dist/packages/ui/src/runtime-product-details.js";
test("M4 UI preserves invariant IDs and distinguishes preview, observation and backup evidence", () => {
  for (const locale of Object.keys(runtimeDetailCopy)) {
    const preview = runtimeProductDetails(locale, {
      executable: false,
      plan: {
        beforeChecks: [{ id: "prior", expected: 1 }],
        afterChecks: [{ id: "final", expected: 0 }],
        m4: {
          checkpoints: [
            { stage: "up", checks: [{ id: "checkpoint", expected: 1 }] },
          ],
        },
      },
    });
    const planned = preview.tables.find(
      (t) => t.title === runtimeDetailCopy[locale].plannedChecks,
    );
    assert.deepEqual(
      planned.rows.map((r) => r[1]),
      ["prior", "final", "checkpoint"],
    );
    assert.ok(
      planned.rows.every((r) => r[3] === runtimeDetailCopy[locale].notRun),
    );
    const actual = runtimeProductDetails(locale, {
      report: {
        stages: [
          {
            stage: "up",
            checks: [{ id: "final", expected: 0, actual: 1, result: "FAIL" }],
          },
        ],
      },
      checkTrace: [
        {
          stage: "up",
          id: "final",
          observedAt: "2026-01-01T00:00:00.000Z",
          elapsedMs: 123,
        },
      ],
      backupTransfer: {
        expectedSha256: "a".repeat(64),
        observedSha256: "b".repeat(64),
        expectedBytes: 100,
        observedBytes: 90,
        limitBytes: 200,
        result: "FAIL",
      },
    });
    assert.deepEqual(
      actual.tables
        .find((t) => t.title === runtimeDetailCopy[locale].checks)
        .rows[0].slice(1),
      ["final", 0, 1, "FAIL"],
    );
    assert.equal(
      actual.tables.find((t) => t.title === runtimeDetailCopy[locale].timing)
        .rows[0][3],
      123,
    );
    assert.equal(
      actual.tables
        .find((t) => t.title === runtimeDetailCopy[locale].transfer)
        .rows[0].at(-1),
      "FAIL",
    );
  }
});
