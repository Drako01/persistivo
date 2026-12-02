import test from "node:test";
import assert from "node:assert/strict";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
test("synthetic integrity and recovery distinguish simulated success from actual database execution", () => {
  const r = projectProductResult("en", "recovery", {
    simulationResult: "PASS",
    executionStatus: "NOT_RUN",
    recoveryStatus: "COMPLETED",
    checks: [
      {
        id: "rows",
        kind: "row-count-unchanged",
        expected: 2,
        observed: 2,
        result: "PASS",
      },
    ],
    snapshots: {
      before: { customers: 1, orders: 2 },
      afterRecovery: { customers: 1, orders: 2 },
    },
    secret: "CANARY",
  });
  assert.ok(
    r.metrics.some(
      ([k, v]) => k === "Synthetic simulation result" && v === "PASS",
    ),
  );
  assert.ok(
    r.metrics.some(
      ([k, v]) => k === "Database execution status" && v === "NOT_RUN",
    ),
  );
  assert.ok(
    r.metrics.some(([k, v]) => k === "Release" && v === "INCONCLUSIVE"),
  );
  assert.ok(r.tables.some((t) => t.title === "Invariant checks"));
  assert.ok(r.tables.some((t) => t.title === "Synthetic recovery snapshots"));
  assert.ok(!JSON.stringify(r).includes("CANARY"));
});
test("baseline and runtime comparison expose only observed differences", () => {
  const baseline = projectProductResult("es-AR", "baseline", {
    sources: [
      { ordinal: 1, status: "modified", beforeFindings: 2, afterFindings: 3 },
    ],
  });
  assert.deepEqual(
    baseline.tables.find((t) => t.title.includes("línea base")).rows,
    [[1, "modified", 2, 3]],
  );
  const runtime = projectProductResult("en", "runtimeCompare", {
    checks: [
      { id: "rollback", before: "PASS", after: "FAIL", change: "REGRESSION" },
    ],
  });
  assert.ok(
    runtime.tables.some((t) =>
      t.rows.some((row) => row.includes("REGRESSION")),
    ),
  );
});
