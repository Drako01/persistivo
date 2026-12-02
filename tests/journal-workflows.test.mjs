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
import { archiveJournal } from "../dist/packages/adapters/src/journal-archive.js";
const raw = await readFile(
  new URL("../fixtures/run-journal.json", import.meta.url),
  "utf8",
);
const hash = createHash("sha256").update(raw).digest("hex");
const name = "journal-review-" + hash + ".json";
test("journal CLI and central inspection are redacted and read-only", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-journal-")),
  );
  try {
    await writeFile(join(root, "run-journal.json"), raw);
    const result = await dispatch(["journal", root, "run-journal.json", hash]);
    assert.equal(result.code, 4);
    const review = JSON.parse(result.stdout);
    assert.equal(review.pendingStatement, 1);
    assert.equal(review.phase, "unknown");
    assert.equal(review.cleanupAuthorized, false);
    assert.doesNotMatch(
      result.stdout,
      new RegExp("a{64}|c{64}|targetSha256|runId"),
    );
    assert.equal(
      (await dispatch(["journal", root, "run-journal.json", "f".repeat(64)]))
        .stdout,
      "",
    );
    assert.equal(
      (await dispatch(["journal", root, "run-journal.json", "bad"])).code,
      2,
    );
    const req = await collectRequest(
      "journal",
      async (key, value) => value,
      () => true,
    );
    assert.deepEqual(req, { action: "journal", file: "run-journal.json" });
    const state = await runWorkflow(root, req);
    for (const [lang, notice] of [
      ["en", "External journal unverified"],
      ["es-AR", "Journal externo sin verificar"],
      ["pt-BR", "Journal externo não verificado"],
    ]) {
      const html = render(lang, state, "a".repeat(32));
      assert.ok(html.includes(notice));
      assert.doesNotMatch(
        html,
        /data-action="cleanup"|data-action="rehearse"|data-action="journal-archive"/,
      );
    }
    assert.deepEqual(await readdir(root), ["run-journal.json"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("explicit archive creates a redacted immutable review and is idempotent", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-review-")),
  );
  try {
    await writeFile(join(root, "run-journal.json"), raw);
    const first = await dispatch(["journal-archive", root, "run-journal.json"]);
    assert.equal(first.code, 4);
    assert.equal(JSON.parse(first.stdout).created, true);
    const second = await archiveJournal(root, "run-journal.json");
    assert.equal(second.created, false);
    const exported = await readFile(join(root, name), "utf8");
    assert.doesNotMatch(exported, new RegExp("a{64}|c{64}|targetSha256|runId"));
    assert.equal(JSON.parse(exported).verdict, "BLOCKED");
    assert.equal(await readFile(join(root, "run-journal.json"), "utf8"), raw);
    assert.deepEqual(
      (await readdir(root)).sort(),
      [name, "run-journal.json"].sort(),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("archive collision preserves existing file and rejects unverified paths", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-review-")),
  );
  try {
    await writeFile(join(root, "run-journal.json"), raw);
    await writeFile(join(root, name), "DO_NOT_REPLACE");
    await assert.rejects(archiveJournal(root, "run-journal.json"));
    assert.equal(await readFile(join(root, name), "utf8"), "DO_NOT_REPLACE");
    await assert.rejects(archiveJournal(root, "../run-journal.json"));
    assert.deepEqual(
      (await readdir(root)).sort(),
      [name, "run-journal.json"].sort(),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
