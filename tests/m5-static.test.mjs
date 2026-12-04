import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewM5StaticProject } from "../dist/packages/adapters/src/m5-evidence-review.js";
import {
  formatM5Report,
  compareM5Reports,
} from "../dist/packages/core/src/m5-evidence.js";
test("static projection has local source links without leaking source paths or SQL", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m5-static-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "001_drop.sql"),
      "DROP TABLE secret_canary_123;",
    );
    let targets;
    const a = await reviewM5StaticProject(
      root,
      "postgresql",
      "16.16",
      "migrations",
      (v) => {
        targets = v;
      },
    );
    assert.ok(a.report.findings.length > 0);
    assert.equal(targets[0].relativePath, "migrations/001_drop.sql");
    assert.equal(targets[0].sha256, a.report.findings[0].sourceSha256);
    assert.equal(a.report.executionStatus, "NOT_RUN");
    for (const format of ["json", "markdown", "junit"]) {
      const output = formatM5Report(a, format);
      assert.ok(!output.includes("secret_canary_123"));
      assert.ok(!output.includes(root));
      assert.ok(!output.includes("migrations/001_drop.sql"));
    }
    assert.equal(
      compareM5Reports(a, a, a.sha256).findingChanges[0].change,
      "existing",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
