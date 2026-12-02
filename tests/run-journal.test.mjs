import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectRunJournal } from "../dist/packages/core/src/run-journal.js";
const target = "c".repeat(64);
const base = () => ({
  schemaVersion: 1,
  kind: "disposable-run-journal",
  runId: "a".repeat(64),
  planSha256: "b".repeat(64),
  statementCount: 2,
  events: [],
});
function append(j, kind, statement = null) {
  const i = j.events.length;
  const targetSha256 =
    kind === "target-recorded" ||
    j.events.some((e) => e.kind === "target-recorded")
      ? target
      : null;
  j.events.push({
    seq: i + 1,
    at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
    kind,
    targetSha256,
    statement,
  });
  return j;
}
const make = (...kinds) =>
  kinds.reduce(
    (j, k) => (Array.isArray(k) ? append(j, ...k) : append(j, k)),
    base(),
  );
const ready = () =>
  make(
    "created",
    "provision-started",
    "target-recorded",
    "fixture-started",
    "fixture-ready",
  );
test("complete journal retains external blocked status even with claimed cleanup", () => {
  const j = ready();
  for (const [kind, n] of [
    ["statement-started", 1],
    ["statement-succeeded", 1],
    ["statement-started", 2],
    ["statement-succeeded", 2],
    ["postcheck-started", null],
    ["postcheck-complete", null],
    ["cleanup-started", null],
    ["cleanup-complete", null],
  ])
    append(j, kind, n);
  const r = inspectRunJournal(j);
  assert.equal(r.completedStatements, 2);
  assert.equal(r.phase, "cleaned");
  assert.equal(r.terminalOutcome, "completed");
  assert.equal(r.claimedCleanup, true);
  assert.equal(r.verdict, "BLOCKED");
  assert.equal(r.cleanupAuthorized, false);
  assert.equal(r.resumeAuthorized, false);
});
test("crash during provisioning retains unknown resource", () => {
  const r = inspectRunJournal(make("created", "provision-started"));
  assert.equal(r.interrupted, true);
  assert.equal(r.residual, true);
  assert.equal(r.resourceUncertain, true);
  assert.equal(r.recovery, "DISCOVER_UNVERIFIED_RESOURCE");
});
test("crash during statement never permits retry", () => {
  const r = inspectRunJournal(append(ready(), "statement-started", 1));
  assert.equal(r.pendingStatement, 1);
  assert.equal(r.interrupted, true);
  assert.equal(r.resumeAuthorized, false);
});
test("uncertain cancel retains pending statement and declared resource", () => {
  const j = append(
    append(append(ready(), "statement-started", 1), "cancel-requested"),
    "outcome-unknown",
  );
  const r = inspectRunJournal(j);
  assert.equal(r.phase, "unknown");
  assert.equal(r.pendingStatement, 1);
  assert.equal(r.cancelRequested, true);
  assert.equal(r.residual, true);
});
test("cancel before provision can be recorded without residual", () => {
  const r = inspectRunJournal(make("created", "cancel-requested", "cancelled"));
  assert.equal(r.terminalOutcome, "cancelled");
  assert.equal(r.residual, false);
});
test("known statement failure stops progression; failed cleanup leaves residual", () => {
  const j = append(
    append(
      append(append(ready(), "statement-started", 1), "statement-failed", 1),
      "cleanup-started",
    ),
    "cleanup-failed",
  );
  const r = inspectRunJournal(j);
  assert.equal(r.failedStatements, 1);
  assert.equal(r.phase, "cleanup-failed");
  assert.equal(r.terminalOutcome, "failed");
  assert.equal(r.residual, true);
});
test("crash during cleanup keeps resource pending", () => {
  const j = append(
    append(append(ready(), "cancel-requested"), "cancelled"),
    "cleanup-started",
  );
  const r = inspectRunJournal(j);
  assert.equal(r.interrupted, true);
  assert.equal(r.residual, true);
  assert.equal(r.cleanupAuthorized, false);
});
const invalidCases = [
  () => make("provision-started"),
  () => make("created", "target-recorded"),
  () => make("created", "created"),
  () => append(ready(), "statement-started", 2),
  () =>
    append(append(ready(), "statement-started", 1), "statement-succeeded", 2),
  () =>
    append(
      append(append(ready(), "statement-started", 1), "statement-failed", 1),
      "statement-started",
      1,
    ),
  () => append(ready(), "postcheck-started"),
  () =>
    append(
      append(append(ready(), "statement-started", 1), "cancel-requested"),
      "cancelled",
    ),
  () => make("created", "provision-started", "cancel-requested", "cancelled"),
  () => make("created", "cleanup-started"),
  () => append(ready(), "cleanup-started"),
  () =>
    append(
      append(
        append(append(ready(), "cancel-requested"), "cancelled"),
        "cleanup-started",
      ),
      "cleanup-started",
    ),
  () => {
    const j = ready();
    j.events[4].targetSha256 = "d".repeat(64);
    return j;
  },
  () => {
    const j = ready();
    j.events[3].seq = 2;
    return j;
  },
  () => {
    const j = ready();
    j.events[3].at = "2025-01-01T00:00:00.000Z";
    return j;
  },
  () => {
    const j = ready();
    j.events[3].at = "2026-02-30T00:00:00.000Z";
    return j;
  },
  () => {
    const j = ready();
    j.events[3].sql = "SECRET_CANARY";
    return j;
  },
  () => {
    const j = ready();
    j.planSha256 = "bad";
    return j;
  },
  () => {
    const j = ready();
    j.events[3].kind = "execute";
    return j;
  },
  () => {
    const j = ready();
    j.events[3].statement = 1;
    return j;
  },
  () => {
    const j = ready();
    j.events[3].targetSha256 = null;
    return j;
  },
  () => {
    const j = ready();
    j.events = [];
    return j;
  },
];
for (const [i, build] of invalidCases.entries())
  test("invalid journal transition or structure " + i, () =>
    assert.throws(() => inspectRunJournal(build())),
  );
