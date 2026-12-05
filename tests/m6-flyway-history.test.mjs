import test from "node:test";
import assert from "node:assert/strict";
import { reviewFlywayDiscoveryLedger } from "../dist/packages/core/src/flyway-discovery-ledger.js";
const paths = ["sql/V1__initial.sql", "sql/R__view.sql", "sql/V2__add.sql"];
const row = (installed_rank, version, script, checksum, success = true) => ({
  installed_rank,
  version,
  script,
  checksum,
  success,
  type: "SQL",
});
const history = {
  schemaVersion: 1,
  kind: "flyway-sql-history",
  coverage: "partial",
  rows: [
    row(1, "1", "V1__initial.sql", 23),
    row(3, null, "R__view.sql", 42),
    row(4, null, "R__view.sql", 43),
  ],
};
test("repeatable reruns preserve history and do not imply duplicate versioned migrations", () => {
  const report = reviewFlywayDiscoveryLedger(paths, history);
  assert.equal(report.states[2].observedRuns, 2);
  assert.equal(report.states[2].checksumChangedBetweenRuns, true);
  assert.ok(!report.findings.some((f) => f.code === "DUPLICATE"));
  assert.ok(report.findings.some((f) => f.code === "NOT_LISTED"));
  assert.deepEqual(report.rankGaps, [{ after: 1, before: 3 }]);
  assert.equal(report.executable, false);
});
test("identity mismatch, duplicate ranks and unsupported native history fail closed", () => {
  assert.throws(() =>
    reviewFlywayDiscoveryLedger(paths, {
      ...history,
      rows: [row(1, "2", "V1__initial.sql", 23)],
    }),
  );
  assert.throws(() =>
    reviewFlywayDiscoveryLedger(paths, {
      ...history,
      rows: [history.rows[0], history.rows[0]],
    }),
  );
  assert.throws(() =>
    reviewFlywayDiscoveryLedger(paths, {
      ...history,
      rows: [{ ...history.rows[0], type: "JAVA" }],
    }),
  );
  const failed = reviewFlywayDiscoveryLedger(paths, {
    ...history,
    rows: [...history.rows, row(5, null, "R__view.sql", 44, false)],
  });
  assert.ok(failed.findings.some((f) => f.code === "FAILED"));
});
