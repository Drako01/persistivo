import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { analyzeEngineProject } from "../dist/packages/adapters/src/engine-project.js";
import { parseEngineProjectConfig } from "../dist/packages/core/src/engine-project-config.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { exportProductResult } from "../dist/packages/ui/src/result-export.js";

const h = (v) => createHash("sha256").update(v).digest("hex");

for (const [engine, version] of [
  ["postgresql", "16.16"],
  ["mysql", "8.4.4"],
  ["mariadb", "11.4.5"],
  ["sqlite", "3.49.1"],
])
  test("integrated static evidence: " + engine, async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "m2-integrated-")),
    );
    const put = (file, value) =>
      writeFile(join(root, file), JSON.stringify(value));
    try {
      await mkdir(join(root, "migrations"));
      const sql = "CREATE TABLE t (id INT);";
      await writeFile(join(root, "migrations", "1_init.sql"), sql);
      const config = {
        schemaVersion: 2,
        engine,
        version,
        directory: "migrations",
        mode: "offline",
        evidence: {
          ledger: "ledger.json",
          before: "PRIVATE_CANARY_before.json",
          after: "PRIVATE_CANARY_after.json",
        },
      };
      assert.throws(() => parseEngineProjectConfig(config));
      await put("config.json", config);
      const ledger = {
        schemaVersion: 1,
        family: engine,
        version,
        entries: [{ name: "1_init.sql", sha256: h(sql) }],
      };
      await put("ledger.json", ledger);
      const snapshot =
        engine === "postgresql"
          ? {
              version,
              scope: ["public"],
              sourceSha256: h("source"),
              tables: [],
            }
          : {
              schemaVersion: 1,
              family: engine,
              version,
              scopeSha256: h("scope"),
              sourceSha256: h("source"),
              objects: [],
              omissions: ["RAW_NAMES"],
            };
      await put(config.evidence.before, snapshot);
      await put(config.evidence.after, snapshot);
      const args = ["engine-static-gate", root, "config.json"];
      const first = await dispatch(args);
      const gate = JSON.parse(first.stdout);
      assert.equal(first.code, gate.policyVerdict === "FAIL" ? 1 : 3);
      assert.equal(
        gate.verdict,
        gate.policyVerdict === "FAIL" ? "FAIL" : "INCONCLUSIVE",
      );
      assert.equal(gate.executable, false);
      assert.equal(gate.integrated.comparable, true);
      assert.equal(gate.integrated.fingerprintBound, true);
      assert.equal(gate.integrated.ledgerIssues, 0);
      assert.deepEqual(gate.integrated.reasons, ["DECLARED_METADATA_ONLY"]);
      assert.deepEqual(JSON.parse((await dispatch(args)).stdout), gate);
      assert.doesNotMatch(first.stdout, /PRIVATE_CANARY/);
      let targets;
      const result = await analyzeEngineProject(
        root,
        "config.json",
        undefined,
        (value) => {
          targets = value;
        },
      );
      for (const source of result.staticGate.integrated.driftSources) {
        const target = targets[source.sourceIndex];
        assert.equal(target.sourceKind, "snapshot");
        assert.equal(target.sha256, source.sha256);
        assert.equal(target.bytes, source.bytes);
      }
      for (const locale of ["en", "es-AR", "pt-BR"]) {
        const ui = projectProductResult(locale, "engineProject", result);
        const exported = exportProductResult(ui, locale, "json").content;
        assert.match(exported, /DECLARED_METADATA_ONLY/);
        assert.doesNotMatch(exported, /PRIVATE_CANARY/);
      }
      await put("ledger.json", { ...ledger, entries: [] });
      const changed = JSON.parse((await dispatch(args)).stdout);
      assert.ok(changed.integrated.reasons.includes("LEDGER_REVIEW_REQUIRED"));
      assert.notEqual(
        changed.integrated.ledgerSha256,
        gate.integrated.ledgerSha256,
      );
      await put(config.evidence.after, {
        ...snapshot,
        sourceSha256: h("different source"),
      });
      const incomparable = JSON.parse((await dispatch(args)).stdout);
      assert.ok(
        incomparable.integrated.reasons.includes("CATALOG_NOT_COMPARABLE"),
      );
      await put("ledger.json", { ...ledger, version: "1.0" });
      assert.equal((await dispatch(args)).code, 4);
      await put("ledger.json", ledger);
      await put("config.json", {
        ...config,
        evidence: { ...config.evidence, ledger: "../outside.json" },
      });
      assert.equal((await dispatch(args)).code, 4);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
