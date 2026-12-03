import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { analyzeEngineFramework } from "../dist/packages/adapters/src/engine-framework.js";
import { readFindingSource } from "../dist/packages/adapters/src/finding-source.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { exportProductResult } from "../dist/packages/ui/src/result-export.js";

const sha = (value) => createHash("sha256").update(value).digest("hex");
const engines = [
  ["postgresql", "16.16"],
  ["mysql", "8.4.4"],
  ["mariadb", "11.4.5"],
  ["sqlite", "3.49.1"],
];
const native = (rows) => ({ kind: "native-ledger-projection", rows });
const state = (value) => ({ kind: "native-state-projection", state: value });
const cases = [
  {
    framework: "flyway",
    id: "1",
    path: "V1__item.sql",
    projection: native([
      { installed_rank: 1, version: "1", checksum: 42, success: false },
    ]),
    code: "FAILED",
  },
  {
    framework: "liquibase",
    id: "dev.item",
    path: "item.sql",
    projection: native([
      {
        id: "item",
        author: "dev",
        orderexecuted: 1,
        md5sum: null,
        exectype: "FAILED",
      },
    ]),
    code: "FAILED",
  },
  {
    framework: "prisma",
    id: "20260101000000",
    path: "20260101000000_item/migration.sql",
    projection: native([
      {
        migration_name: "20260101000000_item",
        checksum: sha("declared"),
        finished: false,
        rolled_back: true,
      },
    ]),
    code: "UNKNOWN_STATE",
  },
  {
    framework: "typeorm",
    id: "Item1700000000000",
    path: "item.sql",
    projection: state({
      rows: [{ id: 1, timestamp: "1700000000000", name: "Item1700000000000" }],
    }),
    code: "CHECKSUM_UNCOMPARABLE",
  },
  {
    framework: "alembic",
    id: "a",
    path: "item.sql",
    projection: state({ heads: ["a", "b"] }),
    code: "UNKNOWN_HEADS",
  },
  {
    framework: "goose",
    id: "1",
    path: "1_item.sql",
    projection: state({
      rows: [{ id: 1, version_id: "1", is_applied: false }],
    }),
    code: "REVERTED",
  },
  {
    framework: "go-migrate",
    id: "1",
    path: "1_item.up.sql",
    projection: state({ version: "1", dirty: true }),
    code: "DIRTY",
  },
];

for (const [engine, version] of engines)
  for (const item of cases)
    test("M2 integrated matrix: " + engine + "/" + item.framework, async () => {
      const root = await realpath(await mkdtemp(join(tmpdir(), "m2-matrix-")));
      const put = (file, value) =>
        writeFile(join(root, file), JSON.stringify(value));
      try {
        const sql =
          "CREATE TABLE item (id INTEGER); CREATE INDEX ix ON item(id);";
        await mkdir(dirname(join(root, item.path)), { recursive: true });
        await writeFile(join(root, item.path), sql);
        const manifest = {
          schemaVersion: 2,
          kind: "framework-sql-export",
          framework: item.framework,
          engine,
          version,
          entries: [
            { id: item.id, path: item.path, sha256: sha(sql), dependsOn: [] },
          ],
          evidence: {
            ledger: "ledger.json",
            before: "PRIVATE_before.json",
            after: "PRIVATE_after.json",
          },
          policy: null,
        };
        const ledger = {
          schemaVersion: 1,
          engine,
          version,
          ledger: {
            schemaVersion: 1,
            framework: item.framework,
            ...item.projection,
          },
        };
        const snapshot =
          engine === "postgresql"
            ? {
                version,
                scope: ["public"],
                sourceSha256: sha("source"),
                tables: [],
              }
            : {
                schemaVersion: 1,
                family: engine,
                version,
                scopeSha256: sha("scope"),
                sourceSha256: sha("source"),
                objects: [],
                omissions: ["RAW_NAMES"],
              };
        await put("manifest.json", manifest);
        await put("ledger.json", ledger);
        await put(manifest.evidence.before, snapshot);
        await put(manifest.evidence.after, snapshot);
        let targets;
        const report = await analyzeEngineFramework(
          root,
          "manifest.json",
          undefined,
          (value) => {
            targets = value;
          },
        );
        const gate = report.staticGate;
        assert.equal(gate.integrated.ledgerCounts[item.code], 1);
        assert.deepEqual(gate.integrated.ledgerDetails, report.ledger &&
          Object.fromEntries(Object.entries(report.ledger).filter(([key]) => key !== "ledgerSha256")));
        assert.equal(gate.integrated.ledgerDetails.completeHistory, false);
        assert.equal(gate.integrated.comparable, true);
        assert.equal(gate.release, "INCONCLUSIVE");
        assert.equal(gate.executable, false);
        assert.deepEqual(gate.dependencies.nodes, [1]);
        assert.ok(gate.riskFindings.length > 0);
        assert.ok(
          gate.riskFindings.every((finding) => finding.sourceHash === sha(sql)),
        );
        assert.ok(["FAIL", "INCONCLUSIVE"].includes(gate.verdict));
        const args = ["engine-framework-gate", root, "manifest.json"];
        const cli = await dispatch(args);
        assert.equal(cli.code, gate.verdict === "FAIL" ? 1 : 3);
        assert.deepEqual(JSON.parse(cli.stdout), gate);
        assert.doesNotMatch(cli.stdout, /PRIVATE_|CREATE TABLE|CREATE INDEX/);
        for (const source of gate.integrated.driftSources) {
          assert.equal(targets[source.sourceIndex].sha256, source.sha256);
          assert.equal(
            (await readFindingSource(root, targets[source.sourceIndex])).text,
            JSON.stringify(snapshot),
          );
        }
        for (const locale of ["en", "es-AR", "pt-BR"]) {
          const ui = projectProductResult(locale, "engineFramework", report);
          assert.ok(
            ui.tables.some((table) =>
              table.rows.some((row) => row.includes(item.code)),
            ),
          );
          assert.doesNotMatch(
            exportProductResult(ui, locale, "json").content,
            /PRIVATE_|CREATE TABLE/,
          );
        }
        await put(manifest.evidence.after, {
          ...snapshot,
          sourceSha256: sha("other"),
        });
        const changed = JSON.parse((await dispatch(args)).stdout);
        assert.equal(changed.integrated.comparable, false);
        assert.ok(
          changed.integrated.reasons.includes("CATALOG_NOT_COMPARABLE"),
        );
        await assert.rejects(
          readFindingSource(
            root,
            targets[gate.integrated.driftSources[1].sourceIndex],
          ),
        );
        await put("ledger.json", { ...ledger, version: "1.0" });
        assert.equal((await dispatch(args)).code, 4);
        await put("ledger.json", ledger);
        await writeFile(join(root, item.path), sql + "\n");
        assert.equal((await dispatch(args)).code, 4);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
