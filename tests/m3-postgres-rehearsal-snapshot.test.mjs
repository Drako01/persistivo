import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  workspaceCatalogQuery,
  persistWorkspaceRehearsalSnapshot,
  reviewWorkspaceRehearsalSnapshots,
} from "../dist/packages/adapters/src/workspace-rehearsal-snapshot.js";

test("owned PostgreSQL snapshot uses M2 catalog comparison and binds observed data", async () => {
  const root = await mkdtemp(join(tmpdir(), "persistivo-m3-pg-"));
  const binding = { runId: "a".repeat(32), planSha256: "b".repeat(64), targetSha256: "c".repeat(64) };
  let rows = [];
  const query = async (sql) => {
    if (sql === workspaceCatalogQuery) return JSON.stringify({
      schemaVersion: 1, kind: "postgresql-catalog-capture",
      serverVersionNum: 160016, transactionReadOnly: true,
      scope: "persistivo_workspace", truncated: false,
      omitted: { otherRelations: 0, unsupportedConstraints: 0, unsupportedIndexes: 0 },
      tables: [{ namespace: "persistivo_workspace", name: "orders",
        columns: [{ name: "id", ordinal: 1, type: "integer", nullable: false, defaultPresent: false }],
        constraints: [], indexes: [] }],
    });
    assert.match(sql, /"persistivo_workspace"\."orders"/);
    return JSON.stringify(rows);
  };
  try {
    assert.match(workspaceCatalogQuery, /BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
    const before = await persistWorkspaceRehearsalSnapshot(root, binding, "before", query);
    rows = [{ id: 1 }];
    const after = await persistWorkspaceRehearsalSnapshot(root, binding, "after", query);
    const review = await reviewWorkspaceRehearsalSnapshots(root, binding);
    assert.equal(review.completeness, "SUPPORTED_SUBSET");
    assert.equal(review.effect, "CHANGED");
    assert.equal(review.drift.differences.length, 0);
    assert.equal(review.before.artifactSha256, before.artifactSha256);
    assert.equal(review.after.artifactSha256, after.artifactSha256);
    await assert.rejects(reviewWorkspaceRehearsalSnapshots(root, {...binding, targetSha256: "d".repeat(64)}), /SNAPSHOT_BINDING/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
