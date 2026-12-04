import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readM5Selection } from "../dist/packages/adapters/src/m5-selection.js";
import {
  previewM5Archive,
  storeM5Archive,
} from "../dist/packages/adapters/src/m5-history.js";
import {
  readM5ArchivedBaseline,
  compareM5ArchivedBaseline,
} from "../dist/packages/adapters/src/m5-baseline.js";
import { reviewM5Policy } from "../dist/packages/adapters/src/m5-policy-review.js";
test("historical baseline is pinned and remains unauthenticated after source drift", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-baseline-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const path = join(root, "migrations", "001_create.sql"),
      selection = {
        schemaVersion: 1,
        kind: "static",
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
      };
    await writeFile(path, "CREATE TABLE a (id integer);");
    await writeFile(join(root, "selection.json"), JSON.stringify(selection));
    const before = await readM5Selection(root, "selection.json"),
      p = await previewM5Archive(root, before);
    await storeM5Archive(root, before, p.approvalSha256);
    const cmp = await compareM5ArchivedBaseline(
      root,
      "selection.json",
      before.sha256,
    );
    assert.equal(cmp.baselineProvenance, "archived-unverified");
    assert.equal(cmp.publicationAuthorized, false);
    const policy = {
      schemaVersion: 2,
      kind: "m5-local-policy",
      scope: "static-review",
      mode: "regression-only",
      current: { selection, sha256: before.sha256 },
      baseline: {
        selection: { schemaVersion: 1, kind: "archive", sha256: before.sha256 },
        sha256: before.sha256,
      },
      dossier: null,
    };
    await writeFile(join(root, "policy.json"), JSON.stringify(policy));
    const gate = await reviewM5Policy(root, "policy.json");
    assert.equal(gate.verdict, "BLOCKED");
    assert.ok(gate.reasons.includes("BASELINE_UNAUTHENTICATED"));
    await writeFile(path, "DROP TABLE a;");
    const after = await compareM5ArchivedBaseline(
      root,
      "selection.json",
      before.sha256,
    );
    assert.ok(after.findingChanges.some((f) => f.change === "new-finding"));
    assert.equal(
      (await readM5ArchivedBaseline(root, before.sha256)).sha256,
      before.sha256,
    );
    await assert.rejects(reviewM5Policy(root, "policy.json"), /STALE/);
    await writeFile(join(root, p.filename), "{}");
    await assert.rejects(readM5ArchivedBaseline(root, before.sha256));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
