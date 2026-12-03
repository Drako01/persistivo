import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import {
  parseWaiverPolicy,
  evaluateWaiverPolicy,
} from "../dist/packages/core/src/waiver-contract.js";
import {
  staticRisks,
  RULE_VERSION,
} from "../dist/packages/core/src/risk-rules.js";
import { summarizeGrammar } from "../dist/packages/core/src/postgres-grammar.js";
import { reviewProjectPolicy } from "../dist/packages/adapters/src/policy-analysis.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const sql = "CREATE INDEX orders_idx ON orders (id); DROP TABLE orders;";
const sha = createHash("sha256").update(sql).digest("hex"),
  findings = staticRisks(summarizeGrammar(sql), sha);
const asOf = "2026-12-01T00:00:00.000Z",
  expiresAt = "2027-01-01T00:00:00.000Z";
const waiver = (f, patch = {}) => ({
  ruleId: f.id,
  ruleVersion: f.ruleVersion,
  sourceHash: f.sourceHash,
  start: f.span.start,
  end: f.span.end,
  owner: "PRIVATE_OWNER_CANARY",
  reason: "PRIVATE_REASON_CANARY",
  expiresAt,
  ...patch,
});
const policy = (waivers) => ({
  schemaVersion: 1,
  kind: "risk-waiver-policy",
  asOf,
  waivers,
});
test("waiver policy separates active, forbidden, expired and stale exact identities", () => {
  const r = evaluateWaiverPolicy(
    findings,
    parseWaiverPolicy(
      policy([
        waiver(findings[0]),
        waiver(findings[1]),
        waiver(findings[0], { ruleVersion: "0.1.0" }),
      ]),
    ),
  );
  assert.equal(r.statuses.active, 1);
  assert.equal(r.statuses.forbidden, 1);
  assert.equal(r.statuses["not-matched"], 1);
  assert.equal(r.open.critical, 1);
  assert.equal(r.open.high, 0);
  assert.equal(r.release, "INCONCLUSIVE");
  assert.equal(r.executable, false);
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE_|orders/);
  const e = evaluateWaiverPolicy(
    findings,
    parseWaiverPolicy(policy([waiver(findings[0], { expiresAt: asOf })])),
  );
  assert.equal(e.statuses.expired, 1);
  assert.equal(e.open.high, 1);
});
test("same source hash and span across duplicate files is ambiguous, never waived", () => {
  const r = evaluateWaiverPolicy(
    [findings[0], structuredClone(findings[0])],
    parseWaiverPolicy(policy([waiver(findings[0])])),
  );
  assert.equal(r.statuses.ambiguous, 1);
  assert.equal(r.waived, 0);
  assert.equal(r.open.high, 2);
});
for (const patch of [
  { owner: "" },
  { reason: "x\nsecret" },
  { expiresAt: "2026-02-30T00:00:00.000Z" },
  { sourceHash: "bad" },
  { start: -1 },
  { end: 0 },
  { ruleId: "unknown" },
  { ruleVersion: "latest" },
  { sql: "secret" },
])
  test("reject invalid waiver " + Object.keys(patch)[0], () =>
    assert.throws(() =>
      parseWaiverPolicy(policy([waiver(findings[0], patch)])),
    ),
  );
test("duplicate scope and non-UTC review time rejected", () => {
  assert.throws(() =>
    parseWaiverPolicy(
      policy([
        waiver(findings[0]),
        waiver(findings[0], { reason: "different" }),
      ]),
    ),
  );
  assert.throws(() => parseWaiverPolicy({ ...policy([]), asOf: "2026-12-01" }));
});
test("policy-review CLI binds reviewed project and raw policy digests; no owner or reason leaks", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-policy-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(join(root, "migrations", "1_a.sql"), sql);
    await writeFile(
      join(root, "config.json"),
      JSON.stringify({
        schemaVersion: 1,
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
        mode: "offline",
      }),
    );
    await writeFile(
      join(root, "policy.json"),
      JSON.stringify(policy([waiver(findings[0])])),
    );
    const r = await reviewProjectPolicy(root, "config.json", "policy.json");
    assert.equal(r.waived, 1);
    assert.match(r.reportSha256, /^[a-f0-9]{64}$/);
    const cli = await dispatch([
      "policy-review",
      root,
      "config.json",
      "policy.json",
    ]);
    assert.equal(cli.code, 4);
    assert.deepEqual(JSON.parse(cli.stdout), r);
    assert.doesNotMatch(cli.stdout, /PRIVATE_|orders|1_a/);
    await writeFile(join(root, "migrations", "2_b.sql"), sql);
    const duplicate = await reviewProjectPolicy(
      root,
      "config.json",
      "policy.json",
    );
    assert.equal(duplicate.waived, 0);
    assert.equal(duplicate.statuses.ambiguous, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("current evaluation cannot resurrect an expired historical waiver", () => {
  const input = parseWaiverPolicy(policy([waiver(findings[0])]));
  const current = evaluateWaiverPolicy(findings, input, expiresAt);
  assert.equal(current.statuses.expired, 1);
  assert.equal(current.waived, 0);
  assert.equal(current.evaluatedAt, expiresAt);
  assert.throws(
    () => evaluateWaiverPolicy(findings, input, "2026-11-30T00:00:00.000Z"),
    /POLICY_FUTURE_AS_OF/,
  );
});
