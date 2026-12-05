import test from "node:test";
import assert from "node:assert/strict";
import {
  projectApproval,
  renderApproval,
} from "../dist/packages/ui/src/approval-review.js";
import { environmentKind } from "../dist/packages/ui/src/project-context.js";
test("M9 approval discloses exact restoration binding and owned scope without raw secrets", () => {
  const digest = "a".repeat(64);
  const value = {
    phase: "execute",
    digest,
    expiresAt: Date.now() + 10000,
    details: {
      engine: "mongodb",
      topology: "single-node-replica",
      transfer: "destination",
      archiveSha256: digest,
      originTargetSha256: digest,
      syntheticOnly: true,
      cpu: 2,
      memoryMiB: 2048,
      password: "secret-canary",
    },
  };
  const projected = projectApproval(value);
  assert.equal(projected.phase, "restore");
  assert.equal(projected.scope, "owned");
  assert.equal(projected.engine, "mongodb");
  assert.equal(projected.hashes.length, 2);
  assert.equal(projected.limits.length, 2);
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.doesNotMatch(
      renderApproval(locale, projected, (v) => v),
      /secret-canary/,
    );
  assert.equal(
    projectApproval({
      ...value,
      details: { engine: "sqlserver", acceptDeveloperLicense: true },
    }).developerLicense,
    true,
  );
  assert.equal(environmentKind("m9Source"), "source");
  for (const action of [
    "mongoRehearse",
    "mongoIndependent",
    "sqlServerRehearse",
    "sqlServerIndependent",
    "m9Cleanup",
  ])
    assert.equal(environmentKind(action), "owned");
  assert.equal(environmentKind("m9History"), "offline");
});
