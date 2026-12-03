import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { verifyFrameworkInputs } from "../dist/packages/adapters/src/framework-analysis.js";
import { rootGuard } from "../dist/packages/adapters/src/runtime-journal-store.js";

const hash = (value) => createHash("sha256").update(value).digest("hex");

test("framework review revalidates manifest and every source before return", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m2-binding-")),
  );
  try {
    const sql = "CREATE TABLE t (id int);";
    const manifest = "{}";
    const entries = [{ path: "V1__t.sql", sha256: hash(sql) }];
    await writeFile(join(root, entries[0].path), sql);
    await writeFile(join(root, "manifest.json"), manifest);
    const guard = await rootGuard(root);
    const verify = () =>
      verifyFrameworkInputs(guard, "manifest.json", hash(manifest), entries);
    await verify();
    await writeFile(join(root, entries[0].path), "DROP TABLE t;");
    await assert.rejects(verify(), /FRAMEWORK_SOURCE_CHANGED/);
    await writeFile(join(root, entries[0].path), sql);
    await writeFile(join(root, "manifest.json"), '{"changed":true}');
    await assert.rejects(verify(), /FRAMEWORK_MANIFEST_CHANGED/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
