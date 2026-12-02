import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  importCatalogCapture,
  captureScope,
} from "../dist/packages/core/src/catalog-capture.js";
import { captureSummary } from "../dist/packages/adapters/src/catalog-capture-analysis.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
const raw = await readFile(
  new URL("../fixtures/catalog-capture.json", import.meta.url),
  "utf8",
);
const input = () => JSON.parse(raw);
test("catalog capture preserves partial provenance and exact declared server version", () => {
  const r = importCatalogCapture(input());
  assert.equal(r.snapshot.engine.version, "16.4");
  assert.equal(r.snapshot.tables.length, 2);
  assert.equal(r.snapshot.provenance, "declared-metadata");
  assert.equal(r.provenance, "external-unverified");
  assert.equal(r.executable, false);
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.equal(r.omitted.unsupportedIndexes, 1);
  assert.equal(r.objects, 9);
});
for (const scope of [
  "pg_catalog",
  "pg_toast",
  "PG_temp",
  "information_schema",
  "a.b",
  "a;b",
  "'public'",
  "a".repeat(64),
])
  test("scope rejected: " + scope, () =>
    assert.throws(() => captureScope(scope)),
  );
test("scope preserves case", () =>
  assert.equal(captureScope("Sales"), "Sales"));
const changes = [
  (x) => (x.schemaVersion = 2),
  (x) => (x.kind = "observed"),
  (x) => (x.serverVersionNum = 130001),
  (x) => (x.serverVersionNum = 1609999),
  (x) => (x.serverVersionNum = 161000),
  (x) => (x.transactionReadOnly = false),
  (x) => (x.truncated = true),
  (x) => (x.scope = "other"),
  (x) => (x.omitted.unsupportedIndexes = -1),
  (x) => (x.omitted.otherRelations = 10000),
  (x) => (x.omitted.secret = "CANARY"),
  (x) => (x.tables[0].columns[0].defaultExpression = "CANARY"),
  (x) => (x.tables[0].namespace = "outside"),
  (x) => (x.tables[0].rows = ["CANARY"]),
  (x) => (x.password = "CANARY"),
  (x) => (x.tables[0].indexes[0].order = ["desc", "asc"]),
  (x) => x.tables.push(x.tables[0]),
];
for (const [i, change] of changes.entries())
  test("invalid capture mutation " + i, () => {
    const x = input();
    change(x);
    assert.throws(() => importCatalogCapture(x));
  });
test("manual extractor is read-only, fixed, bounded and metadata-only by construction", async () => {
  const sql = await readFile(
    new URL("../tools/postgres/catalog-capture.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/);
  assert.match(sql, /SET LOCAL search_path = pg_catalog;/);
  assert.match(sql, /statement_timeout/);
  assert.match(sql, /lock_timeout/);
  assert.match(sql, /:'scope'::text/);
  assert.match(sql, /information_schema/);
  assert.match(sql, /LIMIT 10001/);
  assert.match(sql, /ROLLBACK;/);
  assert.doesNotMatch(
    sql,
    /\b(INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM|DROP TABLE|COPY\s+.*PROGRAM|pg_get_expr)\b/i,
  );
});
test("CLI and Control Center share redacted capture summaries without writes", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-capture-")),
  );
  try {
    await writeFile(join(root, "catalog-capture.json"), raw);
    const hash = createHash("sha256").update(raw).digest("hex");
    const s = await captureSummary(root, "catalog-capture.json", hash);
    assert.equal(s.digestMatched, true);
    assert.equal(s.dependencies, 1);
    assert.equal(s.unresolved, 0);
    const result = await dispatch([
      "capture",
      root,
      "catalog-capture.json",
      hash,
    ]);
    assert.equal(result.code, 3);
    assert.equal(JSON.parse(result.stdout).objects, 9);
    assert.equal(
      (
        await dispatch([
          "capture",
          root,
          "catalog-capture.json",
          "f".repeat(64),
        ])
      ).code,
      4,
    );
    assert.equal(
      (await dispatch(["capture", root, "catalog-capture.json", "wrong"])).code,
      2,
    );
    assert.doesNotMatch(result.stdout, /orders|customers|customer_id/);
    const request = await collectRequest(
      "capture",
      async (key, value) => value,
      () => true,
    );
    assert.deepEqual(request, {
      action: "capture",
      file: "catalog-capture.json",
    });
    const state = await runWorkflow(root, request);
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const html = render(locale, state, "a".repeat(32));
      assert.match(html, /data-action="capture"/);
      assert.doesNotMatch(html, /orders|customers|customer_id/);
    }
    assert.equal(
      await readFile(join(root, "catalog-capture.json"), "utf8"),
      raw,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
