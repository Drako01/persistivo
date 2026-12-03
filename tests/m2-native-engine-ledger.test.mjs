import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { normalizeLiquibaseLedger } from "../dist/packages/core/src/liquibase-ledger.js";
import { analyzeEngineFramework } from "../dist/packages/adapters/src/engine-framework.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { compareFrameworkLedger } from "../dist/packages/core/src/framework-ledger.js";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const engines = [
  ["postgresql", "16.16"],
  ["mysql", "8.4.4"],
  ["mariadb", "11.4.5"],
  ["sqlite", "3.49.1"],
];
for (const [engine, version] of engines)
  test(
    "native ledger through engine framework and CLI: " + engine,
    async () => {
      const root = await realpath(
        await mkdtemp(join(tmpdir(), "persistivo-m2-ledger-")),
      );
      try {
        const sql = "CREATE TABLE item (id integer);";
        await writeFile(join(root, "V1__item.sql"), sql);
        await writeFile(
          join(root, "manifest.json"),
          JSON.stringify({
            schemaVersion: 1,
            kind: "framework-sql-export",
            framework: "flyway",
            engine,
            version,
            entries: [
              {
                id: "1",
                path: "V1__item.sql",
                sha256: sha256(sql),
                dependsOn: [],
              },
            ],
          }),
        );
        const ledger = {
          schemaVersion: 1,
          engine,
          version,
          ledger: {
            schemaVersion: 1,
            kind: "native-ledger-projection",
            framework: "flyway",
            rows: [
              { installed_rank: 1, version: "1", checksum: 42, success: false },
            ],
          },
        };
        await writeFile(join(root, "ledger.json"), JSON.stringify(ledger));
        const report = await analyzeEngineFramework(
          root,
          "manifest.json",
          "ledger.json",
        );
        assert.equal(report.ledger.counts.FAILED, 1);
        assert.equal(report.ledger.counts.CHECKSUM_UNCOMPARABLE, 1);
        assert.equal(report.executable, false);
        assert.equal(report.ledger.writes, false);
        const cli = await dispatch([
          "engine-framework",
          root,
          "manifest.json",
          "ledger.json",
        ]);
        assert.equal(cli.code, 3);
        assert.deepEqual(JSON.parse(cli.stdout), report);
        const ui = projectProductResult("en", "engineFramework", report);
        assert.ok(
          ui.tables.some((t) => t.rows.some((r) => r.includes("FAILED"))),
        );
        await writeFile(
          join(root, "ledger.json"),
          JSON.stringify({ ...ledger, version: "incorrect" }),
        );
        await assert.rejects(
          analyzeEngineFramework(root, "manifest.json", "ledger.json"),
          /FRAMEWORK_LEDGER_BINDING/,
        );
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );

test("duplicate or absent ledger identities cannot hide failed native states", () => {
  const sha256 = "a".repeat(64);
  const applied = {
    id: "1",
    state: "applied",
    checksumKind: "raw-sha256",
    checksum: sha256,
  };
  const r = compareFrameworkLedger(
    { framework: "flyway", entries: [{ id: "1", sha256 }] },
    {
      framework: "flyway",
      entries: [
        applied,
        { ...applied, state: "failed" },
        { ...applied, id: "2", state: "unknown" },
      ],
    },
  );
  assert.equal(r.matched, 0);
  assert.equal(r.counts.DUPLICATE, 1);
  assert.equal(r.counts.FAILED, 1);
  assert.equal(r.counts.UNKNOWN_STATE, 1);
  assert.equal(r.counts.MISSING_LOCAL, 1);
});

test("Liquibase rank discontinuities are observations, not missing history proof", () => {
  const rows = [
    {
      id: "b",
      author: "dev",
      orderexecuted: 7,
      md5sum: null,
      exectype: "MARK_RAN",
    },
    {
      id: "a",
      author: "dev",
      orderexecuted: 2,
      md5sum: null,
      exectype: "EXECUTED",
    },
  ];
  const ledger = normalizeLiquibaseLedger({
    schemaVersion: 2,
    kind: "native-ledger-projection",
    framework: "liquibase",
    coverage: "partial",
    rows,
  });
  const review = compareFrameworkLedger(
    {
      framework: "liquibase",
      entries: ["dev.a", "dev.b", "dev.c"].map((id) => ({
        id,
        sha256: "a".repeat(64),
      })),
    },
    ledger,
  );
  assert.deepEqual(review.rankGaps, [{ after: 2, before: 7 }]);
  assert.equal(review.counts.NOT_LISTED, 1);
  assert.equal(review.counts.UNKNOWN_STATE, 1);
  assert.equal(review.completeHistory, false);
  assert.equal(review.verdict, "INCONCLUSIVE");
  assert.throws(
    () =>
      normalizeLiquibaseLedger({
        schemaVersion: 2,
        kind: "native-ledger-projection",
        framework: "liquibase",
        coverage: "partial",
        rows: [...rows, { ...rows[0], id: "c" }],
      }),
    /AMBIGUOUS_LEDGER_ORDER/,
  );
});
