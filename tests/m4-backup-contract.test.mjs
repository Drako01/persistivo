import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  parseBackupFault,
  incompleteRestoreSql,
} from "../dist/packages/core/src/m4-backup-fault.js";
import {
  checkBackupTransfer,
  observeBackupTransfer,
  checkRestoreTarget,
  corruptArchive,
  truncateArchive,
  injectIncompleteRestore,
} from "../dist/packages/adapters/src/m4-backup-fault.js";
import { validateContractivoConsumerReport } from "../dist/packages/adapters/src/m4-contractivo.js";
const sha = (v) => createHash("sha256").update(v).digest("hex");
test("native transfer guards reject changed archive, budget and identity without changing original bytes", () => {
  const bytes = Buffer.from("PGDMP synthetic archive");
  const expected = sha(bytes);
  checkBackupTransfer(bytes, expected, 1024);
  assert.throws(
    () => checkBackupTransfer(corruptArchive(bytes), expected, 1024),
    /DIGEST_MISMATCH/,
  );
  assert.throws(
    () =>
      checkBackupTransfer(truncateArchive(bytes), expected, 1024, bytes.length),
    /BACKUP_TRUNCATED/,
  );
  assert.equal(sha(bytes), expected);
  assert.equal(
    observeBackupTransfer(bytes, expected, 1024, bytes.length).result,
    "PASS",
  );
  assert.equal(
    observeBackupTransfer(truncateArchive(bytes), expected, 1024, bytes.length)
      .result,
    "FAIL",
  );
  assert.throws(
    () => checkBackupTransfer(bytes, expected, 1),
    /STORAGE_BUDGET/,
  );
  assert.throws(
    () => checkRestoreTarget(expected, expected, { kind: "target-mismatch" }),
    /TARGET_MISMATCH/,
  );
  assert.throws(
    () => checkRestoreTarget(expected, "0".repeat(64)),
    /TARGET_MISMATCH/,
  );
  assert.throws(() =>
    parseBackupFault({ kind: "storage-budget", path: "/tmp" }),
  );
  assert.throws(() =>
    parseBackupFault({
      kind: "restore-incomplete",
      table: "orders;drop",
      key: "id",
      value: 1,
    }),
  );
});
test("incomplete restore injection is limited to one exact key in the owned schema", async () => {
  const fault = parseBackupFault({
    kind: "restore-incomplete",
    table: "orders",
    key: "id",
    value: 1,
  });
  const pg = incompleteRestoreSql(fault, "postgresql");
  assert.equal(
    pg.remove,
    'DELETE FROM "persistivo_workspace"."orders" WHERE "id"=1',
  );
  const calls = [];
  await injectIncompleteRestore(
    fault,
    "postgresql",
    async (sql) => {
      calls.push(sql);
      return calls.length === 1 ? "1" : calls.length === 3 ? "0" : "";
    },
    async () => {},
  );
  assert.deepEqual(calls, [pg.count, pg.remove, pg.count]);
  await assert.rejects(
    injectIncompleteRestore(
      fault,
      "sqlite",
      async () => "2",
      async () => {},
    ),
    /ROW_NOT_UNIQUE/,
  );
});
test("Contractivo native consumer-wire-compatibility v1 is digest and scope bound", () => {
  const body = {
    schemaVersion: 1,
    kind: "consumer-wire-compatibility",
    consumerSha256: "a".repeat(64),
    providerSha256: "b".repeat(64),
    rows: [
      { index: 1, outcome: "PASS", reason: "explicitWireRequirementsMatched" },
    ],
    exitCode: 0,
    limitations: [
      "explicit wire declarations only; no schema subtyping, no provider observation",
      "use consumer-plan/run with explicit independent data assertions",
    ],
  };
  const report = { ...body, digest: sha(JSON.stringify(body)) };
  assert.equal(
    validateContractivoConsumerReport(
      report,
      body.consumerSha256,
      body.providerSha256,
      1,
    ).provenance,
    "external-unverified",
  );
  assert.throws(() =>
    validateContractivoConsumerReport(
      { ...report, digest: "0".repeat(64) },
      body.consumerSha256,
      body.providerSha256,
      1,
    ),
  );
  assert.throws(() =>
    validateContractivoConsumerReport(
      report,
      body.consumerSha256,
      body.providerSha256,
      2,
    ),
  );
  assert.throws(() =>
    validateContractivoConsumerReport(
      { ...report, exitCode: 1 },
      body.consumerSha256,
      body.providerSha256,
      1,
    ),
  );
});
