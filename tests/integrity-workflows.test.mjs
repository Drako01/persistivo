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
test("CLI evaluates good and regressed cases but never reports database success", async () => {
  for (const [file, expected] of [
    ["integrity-good.json", "PASS"],
    ["integrity-regressed.json", "FAIL"],
  ]) {
    const raw = await readFile(join(root, file)),
      hash = createHash("sha256").update(raw).digest("hex");
    const r = await dispatch(["integrity", root, file, hash]);
    assert.equal(r.code, 3);
    const report = JSON.parse(r.stdout);
    assert.equal(report.simulationResult, expected);
    assert.equal(report.digestMatched, true);
    assert.equal(report.verdict, "INCONCLUSIVE");
    assert.match(report.fixtureSha256, /^[a-f0-9]{64}$/);
  }
  assert.equal(
    (await dispatch(["integrity", root, "integrity-good.json", "bad"])).code,
    2,
  );
  assert.equal(
    (await dispatch(["integrity", root, "integrity-good.json", "f".repeat(64)]))
      .code,
    4,
  );
});
test("host-controlled central workflow renders localized synthetic-only metrics", async () => {
  const req = await collectRequest(
    "integrity",
    async (key, value) => value,
    () => true,
  );
  assert.deepEqual(req, { action: "integrity", file: "integrity-good.json" });
  assert.equal(
    await collectRequest(
      "integrity",
      async (key, value) => value,
      () => false,
    ),
    undefined,
  );
  const state = await runWorkflow(root, req);
  for (const [lang, notice] of [
    ["en", "In-memory synthetic checks only"],
    ["es-AR", "Pruebas sintéticas en memoria"],
    ["pt-BR", "Testes sintéticos em memória"],
  ]) {
    const html = render(lang, state, "a".repeat(32));
    assert.ok(html.includes(notice));
    assert.match(html, /data-action="integrity"/);
    assert.doesNotMatch(
      html,
      /data-action="rehearse"|synthetic-backfill|amountCents/,
    );
  }
});
test("unsafe external input fails closed and never writes to workspace", async () => {
  const folder = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-integrity-")),
  );
  try {
    const raw = await readFile(join(root, "integrity-good.json"), "utf8");
    await writeFile(join(folder, "good.json"), raw);
    await writeFile(
      join(folder, "bad.json"),
      raw.replace(
        '"schemaVersion": 1',
        '"password":"SECRET_CANARY","schemaVersion": 1',
      ),
    );
    assert.equal((await dispatch(["integrity", folder, "good.json"])).code, 3);
    const r = await dispatch(["integrity", folder, "bad.json"]);
    assert.equal(r.code, 4);
    assert.equal(r.stdout, "");
    assert.doesNotMatch(r.stderr, /SECRET_CANARY/);
    assert.equal(
      (await dispatch(["integrity", folder, "../good.json"])).code,
      4,
    );
    assert.deepEqual((await readdir(folder)).sort(), ["bad.json", "good.json"]);
    assert.equal(await readFile(join(folder, "good.json"), "utf8"), raw);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
