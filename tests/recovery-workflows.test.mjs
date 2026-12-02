import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readFile,
  realpath,
  mkdtemp,
  writeFile,
  readdir,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
const root = await realpath("fixtures");
test("recovery CLI pins exact bytes, keeps release inconclusive and blocks traversal", async () => {
  const file = "recovery-down.json",
    hash = createHash("sha256")
      .update(await readFile(join(root, file)))
      .digest("hex");
  const r = await dispatch(["recovery", root, file, hash]);
  assert.equal(r.code, 3);
  assert.equal(JSON.parse(r.stdout).digestMatched, true);
  assert.equal((await dispatch(["recovery", root, file, "x"])).code, 2);
  assert.equal(
    (await dispatch(["recovery", root, file, "0".repeat(64)])).code,
    4,
  );
  assert.equal((await dispatch(["recovery", root, "../outside.json"])).code, 4);
});
test("central recovery flow is localized and cancellation stays host controlled", async () => {
  const req = await collectRequest(
    "recovery",
    async (k, v) => v,
    () => true,
  );
  assert.deepEqual(req, { action: "recovery", file: "recovery-down.json" });
  assert.equal(
    await collectRequest(
      "recovery",
      async (k, v) => v,
      () => false,
    ),
    undefined,
  );
  const state = await runWorkflow(root, req);
  for (const [locale, label] of [
    ["en", "Synthetic recovery only"],
    ["es-AR", "Recuperación sintética"],
    ["pt-BR", "Recuperação sintética"],
  ]) {
    const html = render(locale, state, "a".repeat(32));
    assert.ok(html.includes(label));
    assert.match(html, /data-action="recovery"/);
    assert.doesNotMatch(html, /data-action="rehearse"|customerId/);
  }
});
test("strict imports redact malformed inputs and never write a file", async () => {
  const dir = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-recovery-")),
  );
  try {
    const raw = await readFile(join(root, "recovery-down.json"), "utf8");
    await writeFile(
      join(dir, "bad.json"),
      raw.replace(
        '"schemaVersion": 1',
        '"secret":"CANARY_RECOVERY","schemaVersion": 1',
      ),
    );
    const r = await dispatch(["recovery", dir, "bad.json"]);
    assert.equal(r.code, 4);
    assert.equal(r.stdout, "");
    assert.doesNotMatch(r.stderr, /CANARY_RECOVERY/);
    assert.deepEqual(await readdir(dir), ["bad.json"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
