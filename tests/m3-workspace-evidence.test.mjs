import test from "node:test";
import assert from "node:assert/strict";
import { reconcileWorkspaceObservations } from "../dist/packages/adapters/src/workspace-evidence-reconciliation.js";
import { runtimeProductDetails } from "../dist/packages/ui/src/runtime-product-details.js";
const s = (n) => ({
  artifactSha256: n.repeat(64),
  schemaSha256: n.repeat(64),
  dataSha256: n.repeat(64),
  complete: true,
});
const before = s("a"),
  after = s("b");
const review = {
  parentMatched: true,
  parentClean: true,
  claimedResult: "PASS",
  rehearsalSnapshots: {
    completeness: "SUPPORTED_SUBSET",
    comparable: true,
    beforeSha256: before.artifactSha256,
    afterSha256: after.artifactSha256,
    beforeSchemaSha256: before.schemaSha256,
    afterSchemaSha256: after.schemaSha256,
    beforeDataSha256: before.dataSha256,
    afterDataSha256: after.dataSha256,
  },
};
test("successful PostgreSQL evidence requires complete exact snapshots and stage continuity", () => {
  const observed = { ownedBefore: before, ownedAfter: after };
  assert.equal(reconcileWorkspaceObservations([observed], [review]), true);
  for (const bad of [
    null,
    { ...review, parentClean: false },
    { ...review, claimedResult: "FAIL" },
    { ...review, rehearsalSnapshots: null },
    {
      ...review,
      rehearsalSnapshots: {
        ...review.rehearsalSnapshots,
        afterSha256: "c".repeat(64),
      },
    },
  ])
    assert.equal(reconcileWorkspaceObservations([observed], [bad]), false);
  assert.equal(
    reconcileWorkspaceObservations([observed, observed], [review, review]),
    false,
  );
});
test("M3 evidence and failures are visible in all three locales without exposing raw SQL", () => {
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const r = runtimeProductDetails(locale, {
      kind: "relational-journal-review",
      sourceTrace: [
        {
          stage: "up",
          statementSha256: "a".repeat(64),
          sourceRef: { sourceSha256: "b".repeat(64), pointer: "/up/0" },
          result: "FAIL",
          sql: "SECRET_SQL",
        },
      ],
      failures: { SQL: 1, SECRET: 100 },
      residualUnknown: true,
    });
    assert.ok(
      r.tables.some((t) => t.rows.some((row) => row.includes("/up/0"))),
    );
    assert.ok(r.tables.some((t) => t.rows.some((row) => row.includes("SQL"))));
    assert.doesNotMatch(JSON.stringify(r), /SECRET/);
  }
});
