import test from "node:test";
import assert from "node:assert/strict";
import { distributionDossier } from "../tools/release/distribution-dossier.mjs";

const input = {
  version: "1.0.0",
  artifactSha256: "a".repeat(64),
  sourceSha: "b".repeat(40),
  mergeSha: "c".repeat(40),
  qualificationRunId: "123",
  workflowRunId: "456",
  workflowRunAttempt: "2",
  jobs: {
    "github-release": "success",
    marketplace: "success",
    "open-vsx": "skipped",
  },
};
const verify = async (registry, version, artifactSha256) => ({
  schemaVersion: 1,
  kind: "persistivo-distribution-receipt",
  registry,
  publisher: "armotusitio",
  extension: "persistivo",
  version,
  artifactSha256,
  bytes: 1024,
  result: "PASS",
  verifiedAt: "2026-01-01T00:00:00.000Z",
});

test("recovery verifies skipped destinations without granting authority", async () => {
  const seen = [];
  const report = await distributionDossier(input, async (...args) => {
    seen.push(args[0]);
    return verify(...args);
  });
  assert.deepEqual(seen, ["marketplace", "open-vsx"]);
  assert.equal(report.result, "PASS");
  assert.equal(report.grantsPublicationAuthority, false);
  assert.equal(report.destinations[0].commit, input.mergeSha);
  assert.equal(report.workflowRunAttempt, "2");
});

test("missing bytes, wrong receipts and failed jobs never produce clean success", async () => {
  for (const fake of [
    async () => {
      throw Error("REGISTRY_ARTIFACT_MISMATCH");
    },
    async (...args) => ({
      ...(await verify(...args)),
      artifactSha256: "d".repeat(64),
    }),
    async (...args) => ({ ...(await verify(...args)), version: "2.0.0" }),
  ]) {
    const report = await distributionDossier(input, fake);
    assert.equal(report.result, "INCOMPLETE");
    assert.equal(report.distributionComplete, false);
  }
  for (const registry of Object.keys(input.jobs)) {
    const report = await distributionDossier(
      {
        ...input,
        jobs: { ...input.jobs, [registry]: "failure" },
      },
      verify,
    );
    assert.equal(report.result, "INCOMPLETE");
    assert.equal(report.workflowClean, false);
  }
});

test("invalid run identity fails before any network observation", async () => {
  for (const patch of [
    { sourceSha: "main" },
    { version: "../x" },
    { qualificationRunId: "0" },
    { jobs: {} },
  ]) {
    await assert.rejects(
      distributionDossier({ ...input, ...patch }, () => {
        assert.fail("unexpected network access");
      }),
      /DISTRIBUTION_DOSSIER_INPUT|REGISTRY_VERSION/,
    );
  }
});
