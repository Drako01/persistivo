import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFrameworkLedger } from "../dist/packages/core/src/framework-manifest.js";
import { compareFrameworkLedger } from "../dist/packages/core/src/framework-ledger.js";
import { normalizeNativeLedger } from "../dist/packages/core/src/native-framework.js";
import { normalizeLiquibaseLedger } from "../dist/packages/core/src/liquibase-ledger.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";

const manifest = {
  framework: "flyway",
  entries: [1, 2, 3].map((id) => ({
    id: String(id),
    sha256: "a".repeat(64),
    path: "V" + id + "__x.sql",
    dependsOn: [],
  })),
};
test("partial ledger absence is not evidence of a pending migration", () => {
  const value = {
    schemaVersion: 2,
    kind: "native-ledger-projection",
    framework: "flyway",
    coverage: "partial",
    rows: [
      { installed_rank: 4, version: "3", checksum: null, success: false },
      { installed_rank: 1, version: "1", checksum: 42, success: true },
    ],
  };
  const review = compareFrameworkLedger(manifest, normalizeNativeLedger(value));
  assert.equal(review.counts.NOT_LISTED, 1);
  assert.equal(review.counts.NOT_APPLIED, 0);
  assert.equal(review.counts.FAILED, 1);
  assert.equal(review.completeHistory, false);
  assert.deepEqual(review.rankGaps, [{ after: 1, before: 4 }]);
  const ui = projectProductResult("es-AR", "engineFramework", review);
  assert.ok(
    ui.tables.some((t) => t.rows.some((r) => r.includes("NOT_LISTED"))),
  );
  const complete = compareFrameworkLedger(
    manifest,
    normalizeNativeLedger({ ...value, coverage: "declared-complete" }),
  );
  assert.equal(complete.counts.NOT_APPLIED, 1);
  assert.equal(complete.completeHistory, false);
  assert.throws(() =>
    normalizeNativeLedger({ ...value, coverage: "verified" }),
  );
  assert.throws(() => normalizeNativeLedger({ ...value, schemaVersion: 1 }));
});

test("explicit and Liquibase ledgers retain partial coverage", () => {
  const declared = parseFrameworkLedger({
    schemaVersion: 2,
    kind: "framework-ledger-export",
    framework: "flyway",
    coverage: "partial",
    entries: [],
  });
  assert.equal(compareFrameworkLedger(manifest, declared).counts.NOT_LISTED, 3);
  const liquibase = normalizeLiquibaseLedger({
    schemaVersion: 2,
    kind: "native-ledger-projection",
    framework: "liquibase",
    coverage: "partial",
    rows: [],
  });
  assert.equal(liquibase.coverage, "partial");
});

test("Prisma timestamp aliases cannot bind a different migration name", () => {
  const m = {
    framework: "prisma",
    entries: [
      {
        id: "20261130000000",
        path: "20261130000000_init/migration.sql",
        sha256: "a".repeat(64),
        dependsOn: [],
      },
    ],
  };
  const value = {
    schemaVersion: 1,
    kind: "native-ledger-projection",
    framework: "prisma",
    rows: [
      {
        migration_name: "20261130000000_other",
        checksum: "a".repeat(64),
        finished: true,
        rolled_back: false,
      },
    ],
  };
  assert.throws(
    () => normalizeNativeLedger(value, m),
    /FRAMEWORK_NATIVE_IDENTITY/,
  );
  value.rows[0].migration_name = "20261130000000_init";
  const r = compareFrameworkLedger(m, normalizeNativeLedger(value, m));
  assert.equal(r.counts.CHECKSUM_UNCOMPARABLE, 1);
  assert.equal(r.matched, 0);
});
