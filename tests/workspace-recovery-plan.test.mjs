import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildWorkspaceRecovery } from "../dist/packages/adapters/src/workspace-plan.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
async function fixture(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-recovery-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const put = (name, s) => writeFile(join(root, name), s);
    await put(
      "persistivo.json",
      JSON.stringify({
        schemaVersion: 1,
        engine: "postgresql",
        version: "16.16",
        directory: "migrations",
        mode: "offline",
      }),
    );
    await put(
      "migrations/001_a.sql",
      "CREATE TABLE orders (id integer PRIMARY KEY, amount integer); INSERT INTO orders (id,amount) VALUES (1,10);",
    );
    await put(
      "migrations/002_b.sql",
      "UPDATE orders SET amount=20 WHERE id=1; ALTER TABLE orders ADD COLUMN active boolean;",
    );
    await put(
      "down.sql",
      "ALTER TABLE orders DROP COLUMN active; UPDATE orders SET amount=10 WHERE id=1;",
    );
    await put(
      "forward.sql",
      "UPDATE orders SET amount=20 WHERE id=1; ALTER TABLE orders ADD COLUMN active boolean;",
    );
    await put(
      "recovery.json",
      JSON.stringify({
        schemaVersion: 1,
        kind: "workspace-recovery-selection",
        down: "down.sql",
        forward: "forward.sql",
      }),
    );
    await fn(root, put);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test("explicit down restores preceding migration and forward restores final rows and schema", () =>
  fixture(async (root) => {
    const r = await buildWorkspaceRecovery(
      root,
      "persistivo.json",
      "recovery.json",
    );
    assert.equal(r.down.manifest.parentPlanSha256, r.up.planSha256);
    assert.equal(r.forward.manifest.parentPlanSha256, r.down.planSha256);
    assert.deepEqual(r.down.data[0].rows, [[10, 1]]);
    assert.deepEqual(r.forward.data, r.up.data);
    const c = await dispatch([
      "workspace-recovery-plan",
      root,
      "persistivo.json",
      "recovery.json",
    ]);
    assert.equal(c.code, 4);
    assert.equal(JSON.parse(c.stdout).stages.length, 3);
    assert.doesNotMatch(c.stdout, /orders|UPDATE/);
  }));
test("rejects invalid down state, broad SQL, and forward data drift", () =>
  fixture(async (root, put) => {
    await put(
      "down.sql",
      "ALTER TABLE orders DROP COLUMN active; UPDATE orders SET amount=11 WHERE id=1;",
    );
    await assert.rejects(
      buildWorkspaceRecovery(root, "persistivo.json", "recovery.json"),
      /DOWN_STATE_MISMATCH/,
    );
    await put(
      "down.sql",
      "ALTER TABLE orders DROP COLUMN active; UPDATE orders SET amount=10 WHERE id=1;",
    );
    await put(
      "forward.sql",
      "UPDATE orders SET amount=21 WHERE id=1; ALTER TABLE orders ADD COLUMN active boolean;",
    );
    await assert.rejects(
      buildWorkspaceRecovery(root, "persistivo.json", "recovery.json"),
      /FORWARD_STATE_MISMATCH/,
    );
    await put("forward.sql", "DELETE FROM orders;");
    await assert.rejects(
      buildWorkspaceRecovery(root, "persistivo.json", "recovery.json"),
    );
  }));
