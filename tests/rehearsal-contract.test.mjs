import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import {
  parseRehearsalConfig,
  classifyEnvironment,
} from "../dist/packages/core/src/rehearsal-contract.js";
import { generateSyntheticFixture } from "../dist/packages/core/src/synthetic-fixture.js";
import {
  inspectDeclaredTarget,
  inspectDeclaredTargetForPlan,
} from "../dist/packages/core/src/target-inspection.js";
const raw = await readFile(
  new URL("../fixtures/rehearsal-draft.json", import.meta.url),
  "utf8",
);
const draft = () => JSON.parse(raw);
test("strict offline rehearsal contract", () => {
  const c = parseRehearsalConfig(draft());
  assert.equal(c.isolation.network, "none");
  assert.equal(c.cleanup, "owned-only-explicit");
  assert.equal(c.engine.version, "16.4");
});
const changes = [
  (x) => (x.kind = "execute"),
  (x) => (x.engine.family = "mysql"),
  (x) => (x.engine.version = "16"),
  (x) => (x.imageDigest = "postgres:latest"),
  (x) => (x.fixture.kind = "production"),
  (x) => (x.fixture.seed = -1),
  (x) => (x.fixture.rows = 10001),
  (x) => (x.fixture.profile = "custom"),
  (x) => (x.budgets.cpuMillis = 0),
  (x) => (x.budgets.memoryMiB = 4096),
  (x) => (x.budgets.diskMiB = 0),
  (x) => (x.budgets.runSeconds = 601),
  (x) => (x.budgets.statementSeconds = 1),
  (x) => (x.budgets.lockSeconds = 11),
  (x) => (x.isolation.localOnly = false),
  (x) => (x.isolation.network = "host"),
  (x) => (x.isolation.hostMounts = true),
  (x) => (x.isolation.privileged = true),
  (x) => (x.isolation.dockerSocket = true),
  (x) => (x.isolation.publishPorts = true),
  (x) => (x.isolation.imagePull = true),
  (x) => (x.cleanup = "prune"),
  (x) => (x.password = "SECRET_CANARY"),
];
for (const [i, change] of changes.entries())
  test("blocked rehearsal config " + i, () => {
    const x = draft();
    change(x);
    assert.throws(() => parseRehearsalConfig(x));
  });
test("classification cannot enable a source or target", () => {
  for (const kind of ["offline", "source-read-only", "owned-disposable"]) {
    const r = classifyEnvironment({ kind });
    assert.equal(r.writes, false);
    assert.equal(r.network, false);
  }
  for (const kind of ["production", "shared", "unknown"])
    assert.throws(() => classifyEnvironment({ kind }));
});
test("synthetic fixture deterministic and includes deliberate edge cases", () => {
  const spec = draft().fixture,
    a = generateSyntheticFixture(spec),
    b = generateSyntheticFixture(spec);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, generateSyntheticFixture({ ...spec, seed: 43 }));
  assert.equal(a.orders.length, 32);
  assert.equal(new Set(a.orders.map((x) => x.id)).size, 32);
  const customers = new Set(a.customers.map((c) => c.id));
  assert.ok(a.orders.every((o) => customers.has(o.customerId)));
  assert.ok(a.orders.some((o) => o.reference === null));
  assert.ok(a.orders.some((o) => o.reference === ""));
  assert.ok(a.orders.some((o) => o.amountCents === 0));
  assert.ok(a.orders.some((o) => o.amountCents === 1000000));
  assert.equal(
    a.expected.totalAmountCents,
    a.orders.reduce((n, o) => n + o.amountCents, 0),
  );
});
const id = {
  kind: "owned-disposable",
  containerId: "a".repeat(64),
  imageId: "sha256:" + "b".repeat(64),
  planSha256: "c".repeat(64),
  ownerNonceSha256: "d".repeat(64),
  engineVersion: "16.4",
};
const target = () => ({
  identity: { ...id },
  local: true,
  network: "none",
  hostMounts: false,
  privileged: false,
  dockerSocket: false,
  publishedPorts: false,
  cpuMillis: 1000,
  memoryMiB: 512,
  diskMiB: 1024,
});
test("matching declaration is never an authorization", () => {
  const r = inspectDeclaredTarget(id, target());
  assert.equal(r.declaredMatch, true);
  assert.equal(r.verdict, "BLOCKED");
  assert.equal(r.executable, false);
  assert.equal(r.cleanupAuthorized, false);
});
for (const key of [
  "containerId",
  "planSha256",
  "ownerNonceSha256",
  "imageId",
  "engineVersion",
])
  test("identity substitution rejected " + key, () => {
    const a = target();
    a.identity[key] =
      key === "engineVersion"
        ? "17.1"
        : (key === "imageId" ? "sha256:" : "") + "e".repeat(64);
    const r = inspectDeclaredTarget(id, a);
    assert.equal(r.declaredMatch, false);
    assert.equal(r.cleanupAuthorized, false);
  });
for (const key of [
  "hostMounts",
  "privileged",
  "dockerSocket",
  "publishedPorts",
])
  test("unsafe target declaration " + key, () => {
    const a = target();
    a[key] = true;
    assert.equal(inspectDeclaredTarget(id, a).declaredMatch, false);
  });
test("remote, nonisolated and unbounded target rejected", () => {
  const a = target();
  a.local = false;
  a.network = "bridge";
  a.memoryMiB = 0;
  const r = inspectDeclaredTarget(id, a);
  assert.equal(r.declaredMatch, false);
  assert.ok(r.reasons.includes("REMOTE_CONTEXT"));
  assert.ok(r.reasons.includes("NETWORK_NOT_ISOLATED"));
});

test("declared isolation is bounded by the specific draft, never by global ceilings alone", () => {
  const config = draft();
  config.budgets.cpuMillis = 500;
  const result = inspectDeclaredTargetForPlan(
    config,
    id.planSha256,
    id,
    target(),
  );
  assert.equal(result.declaredMatch, false);
  assert.ok(result.reasons.includes("PLAN_BUDGET_EXCEEDED_CPUMILLIS"));
  assert.equal(result.executable, false);
  assert.equal(result.cleanupAuthorized, false);
});
test("plan-bound matching claims still cannot attest image or authorize execution", () => {
  const config = draft(),
    actual = target();
  actual.cpuMillis = config.budgets.cpuMillis;
  actual.memoryMiB = config.budgets.memoryMiB;
  actual.diskMiB = config.budgets.diskMiB;
  const result = inspectDeclaredTargetForPlan(
    config,
    id.planSha256,
    id,
    actual,
  );
  assert.equal(result.declaredMatch, true);
  assert.equal(result.verdict, "BLOCKED");
  assert.ok(result.reasons.includes("IMAGE_MANIFEST_BINDING_UNVERIFIED"));
  const mismatch = inspectDeclaredTargetForPlan(
    config,
    "e".repeat(64),
    id,
    actual,
  );
  assert.equal(mismatch.declaredMatch, false);
  assert.ok(mismatch.reasons.includes("PLAN_BINDING_MISMATCH"));
});
