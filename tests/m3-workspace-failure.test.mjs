import test from "node:test";
import assert from "node:assert/strict";
import {
  parseWorkspaceEvent,
  inspectWorkspaceJournal,
} from "../dist/packages/core/src/workspace-journal.js";

const digest = "a".repeat(64);
const intent = {
  phase: "intent",
  ordinal: 1,
  compiledSha256: digest,
  result: null,
  sqlState: null,
};
test("M3 PostgreSQL journal distinguishes SQL failures from uncertain transport outcomes", () => {
  const sql = {
    ...intent,
    phase: "observed",
    result: "FAIL",
    sqlState: "23505",
    failure: "SQL",
  };
  assert.deepEqual(parseWorkspaceEvent(sql), sql);
  for (const failure of [
    "TIMEOUT",
    "CANCELLED",
    "DISCONNECTED",
    "OUTPUT_LIMIT",
    "TRANSPORT",
    "UNKNOWN",
  ]) {
    const observed = {
      ...intent,
      phase: "observed",
      result: "UNKNOWN",
      failure,
    };
    assert.deepEqual(parseWorkspaceEvent(observed), observed);
    assert.throws(() => parseWorkspaceEvent({ ...observed, result: "OK" }));
  }
  assert.throws(() => parseWorkspaceEvent({ ...intent, failure: "SQL" }));
  assert.throws(() => parseWorkspaceEvent({ ...sql, failure: "TIMEOUT" }));
  const records = [intent, sql].map((event, i) => ({
    sha256: String(i + 1).repeat(64),
    entry: {
      schemaVersion: 1,
      kind: "workspace-checkpoint",
      runId: "b".repeat(32),
      planSha256: digest,
      seq: i + 1,
      previousSha256: i === 0 ? null : "1".repeat(64),
      event,
    },
  }));
  const review = inspectWorkspaceJournal(
    digest,
    [{ ordinal: 1, compiledSha256: digest }],
    records,
  );
  assert.equal(review.failed, true);
  assert.deepEqual(review.failures, { SQL: 1 });
  assert.equal(review.resumeAuthorized, false);
});
