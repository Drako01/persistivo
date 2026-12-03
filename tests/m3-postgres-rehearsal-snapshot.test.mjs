import assert from "node:assert/strict";
import test from "node:test";
import { appendFile, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  workspaceCatalogQuery,
  persistWorkspaceRehearsalSnapshot,
  reviewWorkspaceRehearsalSnapshots,
} from "../dist/packages/adapters/src/workspace-rehearsal-snapshot.js";

test("owned PostgreSQL snapshot uses M2 catalog comparison and binds observed data", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-m3-pg-"),
  );
  const binding = {
    runId: "a".repeat(32),
    planSha256: "b".repeat(64),
    targetSha256: "c".repeat(64),
  };
  let rows = [];
  const query = async (sql) => {
    if (sql === workspaceCatalogQuery)
      return JSON.stringify({
        schemaVersion: 1,
        kind: "postgresql-catalog-capture",
        serverVersionNum: 160016,
        transactionReadOnly: true,
        scope: "persistivo_workspace",
        truncated: false,
        omitted: {
          otherRelations: 0,
          unsupportedConstraints: 0,
          unsupportedIndexes: 0,
        },
        tables: [
          {
            namespace: "persistivo_workspace",
            name: "orders",
            columns: [
              {
                name: "id",
                ordinal: 1,
                type: "integer",
                nullable: false,
                defaultPresent: false,
              },
            ],
            constraints: [],
            indexes: [],
          },
        ],
      });
    assert.match(sql, /"persistivo_workspace"\."orders"/);
    return JSON.stringify(rows);
  };
  try {
    assert.match(
      workspaceCatalogQuery,
      /BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/,
    );
    const before = await persistWorkspaceRehearsalSnapshot(
      root,
      binding,
      "before",
      query,
    );
    rows = [{ id: 1 }];
    const chain = "e".repeat(64);
    const after = await persistWorkspaceRehearsalSnapshot(
      root,
      binding,
      "after",
      query,
      chain,
    );
    const review = await reviewWorkspaceRehearsalSnapshots(
      root,
      binding,
      chain,
    );
    assert.equal(review.completeness, "SUPPORTED_SUBSET");
    assert.equal(review.effect, "CHANGED");
    assert.equal(review.drift.differences.length, 0);
    assert.equal(review.before.artifactSha256, before.artifactSha256);
    assert.equal(review.after.artifactSha256, after.artifactSha256);
    await assert.rejects(
      reviewWorkspaceRehearsalSnapshots(
        root,
        { ...binding, targetSha256: "d".repeat(64) },
        chain,
      ),
      /SNAPSHOT_BINDING/,
    );
    await assert.rejects(
      reviewWorkspaceRehearsalSnapshots(root, binding, "f".repeat(64)),
      /SNAPSHOT_CHAIN/,
    );
    await appendFile(
      join(root, "workspace-snapshot-" + binding.runId + "-before.json"),
      "\n",
    );
    await assert.rejects(
      reviewWorkspaceRehearsalSnapshots(root, binding, chain),
      /SNAPSHOT_CHAIN/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("failed PostgreSQL capture is durable incomplete evidence, never unchanged", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-m3-incomplete-"),
  );
  try {
    const binding = {
      runId: "a".repeat(32),
      planSha256: "b".repeat(64),
      targetSha256: "c".repeat(64),
    };
    const fail = async () => {
      throw Error("CONNECTION_LOST");
    };
    const before = await persistWorkspaceRehearsalSnapshot(
      root,
      binding,
      "before",
      fail,
    );
    const after = await persistWorkspaceRehearsalSnapshot(
      root,
      binding,
      "after",
      fail,
      "d".repeat(64),
    );
    assert.equal(before.complete, false);
    assert.equal(after.schemaSha256, null);
    const review = await reviewWorkspaceRehearsalSnapshots(
      root,
      binding,
      "d".repeat(64),
    );
    assert.equal(review.effect, "UNKNOWN");
    assert.equal(review.completeness, "INCOMPLETE");
    assert.equal(review.drift.comparable, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("missing child journal cannot turn an unobserved operation into complete evidence", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-m3-unbound-"),
  );
  const binding = {
    runId: "a".repeat(32),
    planSha256: "b".repeat(64),
    targetSha256: "c".repeat(64),
  };
  try {
    const fail = async () => {
      throw Error("BASELINE_UNAVAILABLE");
    };
    await persistWorkspaceRehearsalSnapshot(root, binding, "before", fail);
    const after = await persistWorkspaceRehearsalSnapshot(
      root,
      binding,
      "after",
      async () => {
        assert.fail("unbound capture must not query");
      },
      null,
    );
    assert.equal(after.complete, false);
    assert.equal(
      (await reviewWorkspaceRehearsalSnapshots(root, binding, null))
        .completeness,
      "INCOMPLETE",
    );
    await assert.rejects(
      reviewWorkspaceRehearsalSnapshots(root, binding, "d".repeat(64)),
      /SNAPSHOT_CHAIN/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
