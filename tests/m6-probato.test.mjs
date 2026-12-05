import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatch } from "../dist/packages/cli/src/commands.js";

test("Probato SARIF exports static locations only with explicit opt-in", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-sarif-")),
  );
  try {
    const path = "V1__drop.sql";
    const sql = "DROP TABLE private_customer_records;";
    await writeFile(join(root, path), sql);
    await writeFile(
      join(root, "manifest.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "framework-sql-export",
        framework: "flyway",
        engine: "postgresql",
        version: "16.16",
        entries: [
          {
            id: "1",
            path,
            sha256: createHash("sha256").update(sql).digest("hex"),
            dependsOn: [],
          },
        ],
      }),
    );
    const args = ["exchange-probato-sarif", root, "manifest.json"];
    assert.equal((await dispatch(args)).code, 2);
    const result = await dispatch([...args, "--include-source-paths"]);
    assert.equal(result.stderr, "");
    assert.equal(result.code, 4);
    const report = JSON.parse(result.stdout);
    assert.equal(report.version, "2.1.0");
    const findings = report.runs[0].results;
    assert.ok(findings.length > 0);
    assert.equal(
      findings[0].locations[0].physicalLocation.artifactLocation.uri,
      path,
    );
    assert.equal(findings[0].locations[0].physicalLocation.region.startLine, 1);
    assert.ok(!result.stdout.includes("private_customer_records"));
    assert.ok(!result.stdout.includes(root));
    await writeFile(join(root, path), "SELECT 1;");
    const changed = await dispatch([...args, "--include-source-paths"]);
    assert.equal(changed.stdout, "");
    assert.equal(changed.code, 4);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
