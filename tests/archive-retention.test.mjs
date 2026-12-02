import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  rm,
  writeFile,
  readFile,
  readdir,
  link,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { archiveJournal } from "../dist/packages/adapters/src/journal-archive.js";
import {
  previewArchiveRemoval,
  removeReviewArchive,
} from "../dist/packages/adapters/src/archive-retention.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const target = "b".repeat(64),
  at = "2026-12-01T00:00:00.000Z";
const events = [
  "created",
  "provision-started",
  "target-recorded",
  "fixture-started",
  "fixture-ready",
  "statement-started",
  "statement-succeeded",
  "postcheck-started",
  "postcheck-complete",
  "cleanup-started",
  "cleanup-complete",
].map((kind, i) => ({
  seq: i + 1,
  at,
  kind,
  targetSha256: i < 2 ? null : target,
  statement: kind.startsWith("statement-") ? 1 : null,
}));
const input = {
  schemaVersion: 1,
  kind: "disposable-run-journal",
  runId: "a".repeat(64),
  planSha256: "c".repeat(64),
  statementCount: 1,
  events,
};
async function setup(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-archive-")),
  );
  try {
    const original = JSON.stringify(input);
    await writeFile(join(root, "source.json"), original);
    const a = await archiveJournal(root, "source.json"),
      name = "journal-review-" + a.inputSha256 + ".json";
    await fn(root, name, original);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
test("explicit approved removal deletes only a reproducible completed redacted export", async () =>
  setup(async (root, name, original) => {
    const p = await previewArchiveRemoval(root, "source.json");
    assert.equal(p.deleted, false);
    assert.equal(
      (await dispatch(["archive-removal-preview", root, "source.json"])).code,
      4,
    );
    await assert.rejects(
      removeReviewArchive(root, "source.json", "d".repeat(64)),
      /MISMATCH/,
    );
    assert.ok((await readdir(root)).includes(name));
    const r = await removeReviewArchive(root, "source.json", p.approvalSha256);
    assert.equal(r.deleted, true);
    assert.deepEqual(await readdir(root), ["source.json"]);
    assert.equal(await readFile(join(root, "source.json"), "utf8"), original);
    await assert.rejects(
      removeReviewArchive(root, "source.json", p.approvalSha256),
    );
  }));
test("modified archive, hardlink and source drift block removal", async () =>
  setup(async (root, name) => {
    const p = await previewArchiveRemoval(root, "source.json"),
      path = join(root, name),
      bytes = await readFile(path);
    await writeFile(path, Buffer.concat([bytes, Buffer.from(" ")]));
    await assert.rejects(
      removeReviewArchive(root, "source.json", p.approvalSha256),
    );
    await writeFile(path, bytes);
    await link(path, join(root, "other.json"));
    await assert.rejects(
      removeReviewArchive(root, "source.json", p.approvalSha256),
    );
    assert.ok((await readdir(root)).includes(name));
  }));
test("incomplete or residual external claims never qualify even when archived", async () =>
  setup(async (root) => {
    await writeFile(
      join(root, "partial.json"),
      JSON.stringify({ ...input, events: events.slice(0, 6) }),
    );
    await archiveJournal(root, "partial.json");
    await assert.rejects(
      previewArchiveRemoval(root, "partial.json"),
      /PROTECTED/,
    );
    await assert.rejects(previewArchiveRemoval(root, "../outside.json"));
  }));
