import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtemp, realpath, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import {
  runWorkflow,
  collectRequest,
} from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { parseAction } from "../dist/packages/ui/src/actions.js";
const fixtureRoot = await realpath("fixtures");
const nonce = "a".repeat(32);
test("both evidence workflows use host prompts and reject stale requests", async () => {
  const ask = async (key, value) => value;
  assert.deepEqual(await collectRequest("evidence", ask, () => true), {
    action: "evidence",
    file: "evidence.json",
  });
  assert.deepEqual(await collectRequest("baseline", ask, () => true), {
    action: "baseline",
    before: "baseline.json",
    after: "current.json",
  });
  assert.equal(await collectRequest("baseline", ask, () => false), undefined);
  assert.equal(parseAction({ action: "baseline", nonce }, nonce), "baseline");
  assert.equal(
    parseAction({ action: "baseline", nonce, file: "other" }, nonce),
    undefined,
  );
});
test("CLI and central panel import and compare redacted local reports", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-evidence-")),
  );
  try {
    const report = await dispatch([
      "report",
      fixtureRoot,
      "persistivo.json",
      "json",
    ]);
    assert.equal(report.code, 3);
    const raw = report.stdout;
    await writeFile(join(root, "baseline.json"), raw);
    await writeFile(join(root, "current.json"), raw);
    const hash = createHash("sha256").update(raw).digest("hex");
    const imported = await dispatch(["evidence", root, "baseline.json", hash]);
    assert.equal(imported.code, 3);
    assert.equal(JSON.parse(imported.stdout).digestMatched, true);
    assert.equal(JSON.parse(imported.stdout).provenance, "external-unverified");
    assert.equal(
      (await dispatch(["evidence", root, "baseline.json", "f".repeat(64)]))
        .code,
      4,
    );
    assert.equal(
      (await dispatch(["evidence", root, "baseline.json", "bad"])).code,
      2,
    );
    const result = await dispatch([
      "baseline",
      root,
      "baseline.json",
      "current.json",
    ]);
    assert.equal(result.code, 3);
    assert.equal(JSON.parse(result.stdout).counts.unchanged, 2);
    const state = await runWorkflow(root, {
      action: "baseline",
      before: "baseline.json",
      after: "current.json",
    });
    const inspection = await runWorkflow(root, {
      action: "evidence",
      file: "current.json",
    });
    for (const [lang, notice] of [
      ["en", "External, unverified"],
      ["es-AR", "Evidencia estática externa"],
      ["pt-BR", "Evidência estática externa"],
    ]) {
      for (const s of [state, inspection]) {
        const html = render(lang, s, nonce);
        assert.ok(html.includes(notice));
        assert.ok(!html.includes(".sql"));
        assert.ok(!html.includes('data-action="previewJson"'));
      }
    }
    assert.equal(await readFile(join(root, "baseline.json"), "utf8"), raw);
    const bad = JSON.parse(raw);
    bad.password = "SECRET_CANARY";
    await writeFile(join(root, "bad.json"), JSON.stringify(bad));
    const blocked = await dispatch([
      "baseline",
      root,
      "bad.json",
      "current.json",
    ]);
    assert.equal(blocked.code, 4);
    assert.equal(blocked.stdout, "");
    assert.ok(!blocked.stderr.includes("SECRET_CANARY"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
