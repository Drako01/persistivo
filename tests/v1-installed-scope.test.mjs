import test from "node:test";
import assert from "node:assert/strict";
import { verifyV1InstalledScope } from "../tools/release/verify-release.mjs";

test("v1 release requires all installed offline integration receipts", () => {
  const v1 = {
    offlineEngineProfiles: 6,
    frameworkPhases: "PASS",
    nativeExchange: "PASS",
    m9Plans: "PASS",
    enterprise: "PASS",
    mcpContract: "PASS",
    syntheticDemos: "PASS",
    selectedProjects: "PASS",
    policyPublication: "PASS",
    nativeRevisionPhases: "PASS",
    m9CatalogDrift: "PASS",
    enterpriseDependencyObservations: "PASS",
  };
  assert.equal(verifyV1InstalledScope({}, "0.5.0"), true);
  assert.equal(verifyV1InstalledScope({}, "1.0.0"), false);
  assert.equal(verifyV1InstalledScope({ v1 }, "1.0.0"), true);
  for (const key of Object.keys(v1)) {
    const missing = { ...v1 };
    delete missing[key];
    assert.equal(verifyV1InstalledScope({ v1: missing }, "1.0.0"), false);
  }
});
