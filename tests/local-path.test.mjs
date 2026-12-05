import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { localPath } from "../dist/packages/adapters/src/local-path.js";
import { rootGuard } from "../dist/packages/adapters/src/runtime-journal-store.js";
import { previewHarnessMcpConfig } from "../dist/packages/adapters/src/mcp-harness-config.js";

const lowerDrive = (path) =>
  path.replace(/^[A-Z]:/, (drive) => drive.toLowerCase());

test("local paths normalize only the Windows drive letter spelling", () => {
  if (process.platform === "win32") {
    assert.equal(localPath("c:\\Work\\Repo"), "C:\\Work\\Repo");
    assert.equal(localPath("C:\\Work\\repo"), "C:\\Work\\repo");
  } else {
    assert.equal(localPath("/work/Repo"), "/work/Repo");
    assert.equal(localPath("relative"), resolve("relative"));
  }
});

test(
  "a workspace selected with a lowercase drive letter keeps its guarded identity",
  { skip: process.platform !== "win32" && "Windows drive letters only" },
  async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "persistivo-drive-")),
    );
    try {
      const lower = lowerDrive(root);
      assert.notEqual(lower, root);
      const guard = await rootGuard(lower);
      assert.equal(guard.selected, root);
      assert.equal(
        guard.identitySha256,
        (await rootGuard(root)).identitySha256,
      );
      const preview = await previewHarnessMcpConfig(lower, process.execPath);
      assert.match(JSON.stringify(preview), /mcp-stdio/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
