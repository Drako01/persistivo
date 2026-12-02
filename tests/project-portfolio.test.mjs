import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { reviewProjectPortfolio } from "../dist/packages/adapters/src/project-index-analysis.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
test("portfolio reviews disjoint explicit roots and never hides unavailable projects", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-portfolio-")),
  );
  try {
    const projects = [];
    for (const [dir, sql] of [
      ["private_a", "CREATE TABLE a (id integer);"],
      ["private_b", "DROP TABLE b;"],
      ["private_missing", null],
    ]) {
      projects.push({ id: dir, directory: dir, manifest: "manifest.json" });
      if (sql === null) continue;
      await mkdir(join(root, dir));
      await writeFile(join(root, dir, "V1__initial.sql"), sql);
      await writeFile(
        join(root, dir, "manifest.json"),
        JSON.stringify({
          schemaVersion: 1,
          kind: "framework-sql-export",
          framework: "flyway",
          engine: "postgresql",
          version: "16.16",
          entries: [
            {
              id: "1",
              path: "V1__initial.sql",
              sha256: createHash("sha256").update(sql).digest("hex"),
              dependsOn: [],
            },
          ],
        }),
      );
    }
    await writeFile(
      join(root, "index.json"),
      JSON.stringify({ schemaVersion: 1, kind: "project-index", projects }),
    );
    const r = await reviewProjectPortfolio(root, "index.json");
    assert.equal(r.counts.total, 3);
    assert.equal(r.counts.reviewed, 2);
    assert.equal(r.counts.unavailable, 1);
    assert.equal(r.counts.critical, 1);
    assert.equal(r.executable, false);
    assert.doesNotMatch(JSON.stringify(r), /private_|V1__|DROP TABLE/);
    const cli = await dispatch(["project-portfolio", root, "index.json"]);
    assert.equal(cli.code, 4);
    assert.deepEqual(JSON.parse(cli.stdout), r);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
