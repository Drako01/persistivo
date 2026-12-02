import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeEngineDirectory } from "../dist/packages/adapters/src/engine-analysis.js";
import {
  findingTargets,
  readFindingSource,
} from "../dist/packages/adapters/src/finding-source.js";
import { parseFindingMessage } from "../dist/packages/ui/src/product-controls.js";
test("source links accept only bounded row indices and current nonce", () => {
  const nonce = "a".repeat(32),
    message = { action: "openFinding", index: 0, nonce };
  assert.equal(parseFindingMessage(message, nonce), 0);
  for (const value of [
    { ...message, path: "outside.sql" },
    { ...message, index: -1 },
    { ...message, index: 200 },
    { ...message, index: "0" },
    { ...message, nonce: "b".repeat(32) },
  ])
    assert.equal(parseFindingMessage(value, nonce), undefined);
});
test("source review is bound to exact analyzed bytes and refuses changed sources", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-source-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const file = join(root, "migrations", "001_drop.sql");
    await writeFile(file, "DROP TABLE items;\n");
    const report = await analyzeEngineDirectory(
        root,
        "sqlite",
        "3.49.1",
        "migrations",
      ),
      targets = findingTargets(report);
    assert.ok(targets.length);
    assert.ok(targets[0]);
    const opened = await readFindingSource(root, targets[0]);
    assert.equal(opened.text, "DROP TABLE items;\n");
    assert.equal(opened.line, 1);
    await writeFile(file, "DROP TABLE other;\n");
    await assert.rejects(
      () => readFindingSource(root, targets[0]),
      /CHANGED|BYTE_LIMIT/,
    );
    await assert.rejects(
      () =>
        readFindingSource(root, {
          ...targets[0],
          relativePath: "../outside.sql",
        }),
      /INVALID/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
