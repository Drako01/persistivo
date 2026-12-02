import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath } from "node:fs/promises";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { parseAction } from "../dist/packages/ui/src/actions.js";
const root = await realpath("fixtures"),
  nonce = "a".repeat(32);
test("typed plan CLI is stable and redacted; invalid input never executes", async () => {
  const args = ["typed-migration", root, "typed-migration.json"],
    a = await dispatch(args),
    b = await dispatch(args);
  assert.equal(a.code, 4);
  assert.equal(a.stdout, b.stdout);
  const p = JSON.parse(a.stdout);
  assert.equal(p.executable, false);
  assert.equal(p.groups.length, 6);
  assert.equal(p.blocked, false);
  assert.doesNotMatch(a.stdout, /ALTER TABLE|CREATE INDEX|persistivo_typed/);
  const blocked = await dispatch([
    "typed-migration",
    root,
    "typed-migration-blocked.json",
  ]);
  assert.equal(JSON.parse(blocked.stdout).blocked, true);
  assert.equal(
    (await dispatch(["typed-migration", root, "../outside.json"])).code,
    4,
  );
  assert.equal((await dispatch([...args, "--apply"])).code, 2);
});
test("control center uses trusted host-mediated read-only planning in three languages", async () => {
  const req = await collectRequest(
    "typedMigration",
    async (k, v) => v,
    () => true,
  );
  assert.deepEqual(req, {
    action: "typedMigration",
    file: "typed-migration.json",
  });
  const state = await runWorkflow(root, req);
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const html = render(locale, state, nonce);
    assert.match(html, /data-action="typedMigration"/);
    assert.doesNotMatch(html, /data-action="apply"|data-action="execute"/);
  }
  assert.equal(
    await collectRequest(
      "typedMigration",
      async (k, v) => v,
      () => false,
    ),
    undefined,
  );
  assert.equal(
    parseAction(
      { action: "typedMigration", nonce, sql: "DROP TABLE x" },
      nonce,
    ),
    undefined,
  );
});
