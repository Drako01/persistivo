import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { analyzeEngineFramework } from "../dist/packages/adapters/src/engine-framework.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";

const h = (value) => createHash("sha256").update(value).digest("hex");
const cases = [
  [
    "flyway",
    "1",
    "V1__item.sql",
    {
      kind: "native-ledger-projection",
      rows: [{ installed_rank: 1, version: "1", checksum: 42, success: false }],
    },
    "FAILED",
  ],
  [
    "go-migrate",
    "1",
    "1_item.up.sql",
    { kind: "native-state-projection", state: { version: "1", dirty: true } },
    "DIRTY",
  ],
  [
    "alembic",
    "a",
    "item.sql",
    { kind: "native-state-projection", state: { heads: ["a", "b"] } },
    "MULTIPLE_HEADS",
  ],
  [
    "goose",
    "1",
    "1_item.sql",
    {
      kind: "native-state-projection",
      state: { rows: [{ id: 1, version_id: "1", is_applied: false }] },
    },
    "REVERTED",
  ],
];

for (const [framework, id, path, projection, code] of cases)
  test("integrated native review: " + framework, async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), "m2-fw-")));
    const put = (file, value) =>
      writeFile(join(root, file), JSON.stringify(value));
    try {
      const engine = "postgresql",
        version = "16.16";
      const sql =
        "CREATE TABLE item (id integer); CREATE INDEX ix ON item(id);";
      await writeFile(join(root, path), sql);
      const manifest = {
        schemaVersion: 2,
        kind: "framework-sql-export",
        framework,
        engine,
        version,
        entries: [{ id, path, sha256: h(sql), dependsOn: [] }],
        evidence: {
          ledger: "ledger.json",
          before: "before.json",
          after: "after.json",
        },
        policy: null,
      };
      await put("manifest.json", manifest);
      await put("ledger.json", {
        schemaVersion: 1,
        engine,
        version,
        ledger: { schemaVersion: 1, framework, ...projection },
      });
      const snapshot = {
        version,
        scope: ["public"],
        sourceSha256: h("source"),
        tables: [],
      };
      await put("before.json", snapshot);
      await put("after.json", snapshot);
      let targets;
      const report = await analyzeEngineFramework(
        root,
        "manifest.json",
        undefined,
        (value) => {
          targets = value;
        },
      );
      assert.equal(report.staticGate.integrated.ledgerCounts[code], 1);
      assert.equal(report.staticGate.verdict, "FAIL");
      assert.equal(report.executable, false);
      assert.equal(report.staticGate.integrated.comparable, true);
      for (const source of report.staticGate.integrated.driftSources) {
        assert.equal(targets[source.sourceIndex].sourceKind, "snapshot");
        assert.equal(targets[source.sourceIndex].sha256, source.sha256);
      }
      const cli = await dispatch(["engine-framework", root, "manifest.json"]);
      assert.equal(cli.code, 3);
      assert.deepEqual(JSON.parse(cli.stdout), report);
      const gateCli = await dispatch([
        "engine-framework-gate",
        root,
        "manifest.json",
      ]);
      assert.equal(gateCli.code, 1);
      assert.deepEqual(JSON.parse(gateCli.stdout), report.staticGate);
      await put("policy.json", {
        schemaVersion: 2,
        engine,
        version,
        mode: "regression-only",
        baseline: report.staticGate.baseline,
        policy: {
          schemaVersion: 1,
          kind: "risk-waiver-policy",
          asOf: "2020-01-01T00:00:00.000Z",
          waivers: [],
        },
      });
      await put("manifest.json", { ...manifest, policy: "policy.json" });
      const regression = await analyzeEngineFramework(root, "manifest.json");
      assert.equal(regression.staticGate.policyVerdict, "PASS");
      assert.equal(regression.staticGate.verdict, "INCONCLUSIVE");
      assert.equal(regression.staticGate.comparable, true);
      assert.equal(
        regression.staticGate.baseline.scopeSha256,
        report.staticGate.baseline.scopeSha256,
      );
      for (const locale of ["en", "es-AR", "pt-BR"]) {
        const ui = projectProductResult(locale, "engineFramework", report);
        assert.ok(
          ui.tables.some((table) =>
            table.sourceIndexes?.some(
              (i) => targets[i]?.sourceKind === "snapshot",
            ),
          ),
        );
      }
      const risk = report.files[0].findings.find(
        (finding) => finding.severity === "high" && finding.waivable,
      );
      assert.ok(risk);
      const policy = {
        schemaVersion: 2,
        engine,
        version,
        mode: "strict",
        baseline: null,
        policy: {
          schemaVersion: 1,
          kind: "risk-waiver-policy",
          asOf: "2020-01-01T00:00:00.000Z",
          waivers: [
            {
              ruleId: risk.id,
              ruleVersion: risk.ruleVersion,
              sourceHash: risk.sourceHash,
              start: risk.span.start,
              end: risk.span.end,
              owner: "fixture-owner",
              reason: "fixture-only",
              expiresAt: "9999-12-31T23:59:59.999Z",
            },
          ],
        },
      };
      await put("policy.json", policy);
      assert.equal(
        (await dispatch(["engine-framework-gate", root, "manifest.json"])).code,
        4,
      );
      await put("policy.json", {
        ...policy,
        schemaVersion: 3,
        scopeSha256: h("other-project"),
      });
      assert.equal(
        (await dispatch(["engine-framework-gate", root, "manifest.json"])).code,
        4,
      );
      await put("policy.json", {
        ...policy,
        schemaVersion: 3,
        scopeSha256: report.staticGate.baseline.scopeSha256,
      });
      const scoped = await analyzeEngineFramework(root, "manifest.json");
      assert.equal(scoped.staticGate.waived, 1);
      assert.equal(scoped.executable, false);
      await assert.rejects(
        analyzeEngineFramework(root, "manifest.json", "ledger.json"),
        /FRAMEWORK_LEDGER_BINDING/,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
