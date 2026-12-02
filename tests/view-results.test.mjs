import test from "node:test";
import assert from "node:assert/strict";
import {
  ViewResults,
  reviewView,
} from "../dist/packages/extension/src/view-results.js";
const state = (action) => ({
  kind: "product",
  result: { action, tables: [], metrics: [] },
});
test("view reviews are project-bound and isolated by configuration identity", () => {
  const cache = new ViewResults(),
    migration = state("engineAnalyze"),
    schema = state("relationalCatalog");
  cache.bind("project-a", "a");
  cache.remember("project-a", migration, [null]);
  cache.remember("project-a", schema, []);
  assert.equal(reviewView(migration), "migrations");
  assert.equal(cache.get("project-a", "migrations").state, migration);
  assert.equal(cache.get("project-a", "schema").state, schema);
  assert.equal(cache.get("project-a", "overview").state, schema);
  assert.equal(cache.get("project-b", "schema"), undefined);
  cache.bind("project-a", "b");
  assert.equal(cache.get("project-a", "schema"), undefined);
  cache.remember("project-a", schema, []);
  cache.bind("project-b", "b");
  assert.equal(cache.get("project-b", "schema"), undefined);
  cache.clear();
  assert.equal(cache.get("project-a", "all"), undefined);
});
test("failed, busy and cancelled review states cannot enter cache", () => {
  const cache = new ViewResults();
  cache.bind("p", "a");
  for (const kind of [
    "idle",
    "busy",
    "blocked",
    "failed",
    "changed",
    "noFolder",
  ])
    cache.remember("p", { kind }, []);
  assert.equal(cache.get("p", "all"), undefined);
});

test("credential and retention operations retain their settings view", () => {
  assert.equal(reviewView(state("manageCredential")), "settings");
  assert.equal(reviewView(state("removeReviewArchive")), "settings");
});
