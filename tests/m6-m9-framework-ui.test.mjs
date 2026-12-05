import { test } from "node:test";
import assert from "node:assert/strict";
import { assertOperationCoverage } from "../dist/packages/ui/src/operation-groups.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { isRelationalAction } from "../dist/packages/ui/src/actions.js";

test("new framework operations are covered and routed", () => {
  assertOperationCoverage();
  for (const action of [
    "frameworkDiscover",
    "liquibaseTextManifest",
    "sqlServerFramework",
  ])
    assert.ok(isRelationalAction(action));
});
test("SQL Server framework output exposes only bounded declared facts in every locale", () => {
  const raw = {
    kind: "sqlserver-framework-review",
    framework: "flyway",
    statements: 2,
    totalBytes: 10,
    files: [
      {
        ordinal: 1,
        sha256: "a".repeat(64),
        batches: 1,
        statements: 2,
        transactions: {
          groups: [
            {
              begin: { batch: 1 },
              end: { batch: 1 },
              statements: 0,
              outcome: "declared-commit",
            },
          ],
        },
      },
    ],
    ledger: {
      findings: [
        { ordinal: 1, code: "CHECKSUM_CHANGED" },
        { ordinal: 2, code: "private-secret" },
      ],
    },
  };
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const result = projectProductResult(locale, "sqlServerFramework", raw);
    assert.equal(result.tables.length, 3);
    assert.ok(JSON.stringify(result).includes("CHECKSUM_CHANGED"));
    assert.ok(!JSON.stringify(result).includes("private-secret"));
    assert.ok(JSON.stringify(result).includes("INCONCLUSIVE"));
  }
});
