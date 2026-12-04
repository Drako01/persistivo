import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  rm,
  readdir,
  writeFile,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publishRuntimeArtifact } from "../dist/packages/adapters/src/runtime-journal-store.js";

test("failed immutable publication preserves existing evidence and removes only its own temporary file", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "m3-artifact-"));
  const name = "relational-plan-" + "a".repeat(32) + ".json";
  try {
    await writeFile(join(root, name), '{"existing":true}');
    await assert.rejects(
      publishRuntimeArtifact(root, name, '{"replacement":true}'),
    );
    assert.equal(await readFile(join(root, name), "utf8"), '{"existing":true}');
    assert.deepEqual(await readdir(root), [name]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
