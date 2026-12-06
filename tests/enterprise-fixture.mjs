// Enterprise snapshots, policy and portfolio shared by the enterprise and MCP tests.
import { createHash } from "node:crypto";
export const d = (c) => c.repeat(64),
  hash = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
export const base = {
  schemaVersion: 1,
  kind: "persistivo-enterprise-snapshot",
  projectSha256: d("a"),
  scopeSha256: d("b"),
  engine: "mongodb",
  version: "8.0.1",
  environment: "development",
  capturedAt: "2026-12-01T00:00:00.000Z",
  coverage: "declared-complete",
  objects: [
    { identitySha256: d("c"), definitionSha256: d("d"), dependencies: [] },
    {
      identitySha256: d("e"),
      definitionSha256: d("f"),
      dependencies: [d("c")],
    },
  ],
  findings: [],
};
export const next = {
  ...base,
  capturedAt: "2026-12-02T00:00:00.000Z",
  objects: [{ ...base.objects[0], definitionSha256: d("1") }, base.objects[1]],
  findings: [{ identitySha256: d("2"), severity: "critical" }],
};
const body = {
  schemaVersion: 1,
  kind: "persistivo-organization-policy",
  maxCritical: 0,
  maxHigh: 1,
  maxDrift: 0,
  requireComplete: true,
};
export const policy = { ...body, policySha256: hash(body) };
export const portfolio = {
  schemaVersion: 1,
  kind: "persistivo-enterprise-portfolio",
  snapshots: [base, next, { ...next, environment: "staging" }],
};
