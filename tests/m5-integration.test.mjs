import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  mkdir,
  writeFile,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { reviewM5StaticProject } from "../dist/packages/adapters/src/m5-evidence-review.js";
import {
  formatM5Report,
  importM5Report,
  compareM5Reports,
} from "../dist/packages/core/src/m5-evidence.js";
import {
  previewM5Archive,
  storeM5Archive,
  m5History,
} from "../dist/packages/adapters/src/m5-history.js";
import {
  projectProductResult,
  localizeProductResult,
} from "../dist/packages/ui/src/product-result.js";
import { exportProductResult } from "../dist/packages/ui/src/result-export.js";

test("four engine reports: canonical CLI/core parity, strict import, redacted display and export", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m5-golden-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "001_drop.sql"),
      "DROP TABLE canary_private_table;",
    );
    for (const [engine, version] of [
      ["postgresql", "16.16"],
      ["mysql", "8.4.4"],
      ["mariadb", "11.4.5"],
      ["sqlite", "3.49.1"],
    ]) {
      const report = await reviewM5StaticProject(
        root,
        engine,
        version,
        "migrations",
      );
      const result = await dispatch([
        "m5-static-report",
        root,
        engine,
        version,
        "migrations",
        "json",
      ]);
      assert.equal(result.code, 3);
      assert.equal(result.stderr, "");
      assert.equal(result.stdout, formatM5Report(report, "json"));
      assert.equal(
        importM5Report(JSON.parse(result.stdout)).sha256,
        report.sha256,
      );
      assert.equal(report.report.engine, engine);
      assert.equal(report.report.executionStatus, "NOT_RUN");
      assert.equal(report.report.outcome, "INCONCLUSIVE");
      for (const locale of ["en", "es-AR", "pt-BR"]) {
        const projection = projectProductResult(
          locale,
          "engineAnalyze",
          report,
        );
        for (const format of ["json", "markdown", "junit"]) {
          const text = exportProductResult(projection, locale, format).content;
          assert.doesNotMatch(
            text,
            /canary_private_table|DROP TABLE|migrations\/001_drop.sql/,
          );
          assert.ok(!text.includes(root));
        }
      }
      const comparison = compareM5Reports(report, report, report.sha256);
      assert.equal(comparison.staticComparable, true);
      assert.equal(comparison.comparable, false);
      const en = projectProductResult("en", "relationalCompare", comparison);
      assert.equal(localizeProductResult(en, "es-AR").locale, "es-AR");
    }
    const invalid = await dispatch([
      "m5-static-report",
      root,
      "canary_password",
      "3.49.1",
      "migrations",
      "json",
    ]);
    assert.equal(invalid.code, 4);
    assert.equal(invalid.stdout, "");
    assert.doesNotMatch(invalid.stderr, /canary_password/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("concurrent archive writers never overwrite and stale lock preserves files", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m5-concurrent-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "001_drop.sql"),
      "DROP TABLE canary_private_table;",
    );
    const report = await reviewM5StaticProject(
      root,
      "sqlite",
      "3.49.1",
      "migrations",
    );
    const p = await previewM5Archive(root, report);
    const attempts = await Promise.allSettled([
      storeM5Archive(root, report, p.approvalSha256),
      storeM5Archive(root, report, p.approvalSha256),
    ]);
    assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
    const bytes = await readFile(join(root, p.filename));
    await mkdir(join(root, ".persistivo-m5-archive-lock"));
    await assert.rejects(storeM5Archive(root, report, p.approvalSha256));
    assert.deepEqual(await readFile(join(root, p.filename)), bytes);
    assert.equal((await m5History(root)).rows.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
