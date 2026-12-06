import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  prepareOrganizationPolicy,
  verifyOrganizationPolicy,
} from "../dist/packages/adapters/src/enterprise-policy.js";
import { saveNewReviewedConfiguration } from "../dist/packages/adapters/src/engine-config-publication.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const draft = {
  schemaVersion: 1,
  kind: "persistivo-organization-policy-draft",
  maxCritical: 0,
  maxHigh: 0,
  maxDrift: 0,
  requireComplete: true,
};
test("policy creation is canonical, digest bound, and rejects additional authority fields", () => {
  const policy = prepareOrganizationPolicy(draft);
  assert.equal(
    policy.policySha256,
    prepareOrganizationPolicy({ ...draft }).policySha256,
  );
  assert.equal(
    verifyOrganizationPolicy(policy).policySha256,
    policy.policySha256,
  );
  assert.throws(() => verifyOrganizationPolicy({ ...policy, maxHigh: 10 }));
  assert.throws(() =>
    prepareOrganizationPolicy({ ...draft, publicationAuthorized: true }),
  );
});
test("policy CLI, create-only publication and enterprise gate keep release independent", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-org-policy-")),
  );
  try {
    await writeFile(join(root, "draft.json"), JSON.stringify(draft));
    const preview = await dispatch([
      "enterprise-policy-prepare",
      root,
      "draft.json",
    ]);
    assert.equal(preview.code, 0);
    const policy = JSON.parse(preview.stdout);
    await saveNewReviewedConfiguration(
      root,
      "organization-policy.json",
      policy,
    );
    const original = await readFile(join(root, "organization-policy.json"));
    await assert.rejects(
      saveNewReviewedConfiguration(
        root,
        "organization-policy.json",
        prepareOrganizationPolicy({ ...draft, maxHigh: 1 }),
      ),
    );
    assert.deepEqual(
      await readFile(join(root, "organization-policy.json")),
      original,
    );
    const snapshot = {
      schemaVersion: 1,
      kind: "persistivo-enterprise-snapshot",
      projectSha256: "a".repeat(64),
      scopeSha256: "b".repeat(64),
      engine: "mongodb",
      version: "8.0.1",
      environment: "development",
      capturedAt: "2026-12-04T00:00:00.000Z",
      coverage: "partial",
      objects: [],
      findings: [],
    };
    await writeFile(
      join(root, "portfolio.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "persistivo-enterprise-portfolio",
        snapshots: [snapshot],
      }),
    );
    const args = [
      "enterprise-gate",
      root,
      "portfolio.json",
      "organization-policy.json",
    ];
    const blocked = await dispatch(args);
    assert.equal(blocked.code, 1);
    assert.equal(JSON.parse(blocked.stdout).publicationAuthorized, false);
    await writeFile(
      join(root, "portfolio.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "persistivo-enterprise-portfolio",
        snapshots: [{ ...snapshot, coverage: "declared-complete" }],
      }),
    );
    const reviewed = await dispatch(args);
    assert.equal(reviewed.code, 3);
    assert.equal(JSON.parse(reviewed.stdout).verdict, "INCONCLUSIVE");
    assert.equal(JSON.parse(reviewed.stdout).publicationAuthorized, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("enterprise gate reconciles comparison-only policy violations", async () => {
  const { enterpriseGate, enterpriseReview } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-org-comparison-")),
  );
  try {
    const policy = prepareOrganizationPolicy(draft);
    const d = (c) => c.repeat(64);
    const first = {
      schemaVersion: 1,
      kind: "persistivo-enterprise-snapshot",
      projectSha256: d("a"),
      scopeSha256: d("b"),
      engine: "mongodb",
      version: "8.0.1",
      environment: "development",
      capturedAt: "2026-12-04T00:00:00.000Z",
      coverage: "declared-complete",
      objects: [
        { identitySha256: d("c"), definitionSha256: d("d"), dependencies: [] },
      ],
      findings: [],
    };
    const second = {
      ...first,
      environment: "production",
      objects: [{ ...first.objects[0], definitionSha256: d("e") }],
    };
    await writeFile(join(root, "policy.json"), JSON.stringify(policy));
    await writeFile(
      join(root, "portfolio.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "persistivo-enterprise-portfolio",
        snapshots: [first, second],
      }),
    );
    const gate = enterpriseGate(
      await enterpriseReview(root, "portfolio.json", "policy.json"),
    );
    assert.equal(gate.verdict, "BLOCKED");
    assert.equal(gate.violations, 1);
    assert.equal(gate.publicationAuthorized, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("policy publication binds exact draft bytes and workspace, never replaces", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-policy-")),
  );
  const other = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-policy-")),
  );
  try {
    const body = JSON.stringify(draft);
    await writeFile(join(root, "draft.json"), body);
    await writeFile(join(other, "draft.json"), body);
    const preview = async () => {
      const result = await dispatch([
        "enterprise-policy-preview",
        root,
        "draft.json",
      ]);
      assert.equal(result.code, 3);
      return JSON.parse(result.stdout);
    };
    const publish = (dir, approval) =>
      dispatch(["enterprise-policy-publish", dir, "draft.json", approval]);
    const first = await preview();
    assert.equal(first.executable, false);
    await assert.rejects(readFile(join(root, "organization-policy.json")));
    assert.equal((await publish(other, first.approvalSha256)).code, 4);
    await writeFile(join(root, "draft.json"), body + "\n");
    const second = await preview();
    assert.equal(second.policy.policySha256, first.policy.policySha256);
    assert.notEqual(second.approvalSha256, first.approvalSha256);
    assert.equal((await publish(root, first.approvalSha256)).code, 4);
    assert.equal((await publish(root, second.approvalSha256)).code, 0);
    const saved = await readFile(join(root, "organization-policy.json"));
    assert.equal((await publish(root, second.approvalSha256)).code, 4);
    assert.deepEqual(
      await readFile(join(root, "organization-policy.json")),
      saved,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(other, { recursive: true, force: true });
  }
});
