import assert from "node:assert/strict";
import { test } from "node:test";
import {
  projectProductResult,
  localizeProductResult,
} from "../dist/packages/ui/src/product-result.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { exportProductResult } from "../dist/packages/ui/src/result-export.js";

test("risk facets retain finding indexes across locale changes", () => {
  const result = projectProductResult("en", "engineFramework", {
    files: [
      {
        findings: [
          { id: "DROP-TABLE", severity: "critical", line: 1, column: 1 },
          { id: "LOCK", severity: "high", line: 2, column: 1 },
        ],
      },
    ],
  });
  const original = result.tables.find((t) => t.sourceLinked);
  assert.deepEqual(original.rowFilters, ["critical", "high"]);
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const localized = localizeProductResult(result, locale);
    const table = localized.tables.find((t) => t.sourceLinked);
    assert.deepEqual(table.rowFilters, original.rowFilters);
    const html = render(locale, { kind: "product", result }, "a".repeat(32), {
      sources: [true, true],
    });
    assert.match(html, /id="result-facet"/);
    assert.match(html, /data-result-facet="critical"/);
    assert.match(html, /data-source-index="1"/);
  }
});

test("drift filters preserve uncertainty and component hash in redacted export", () => {
  const key = "a".repeat(64);
  const result = projectProductResult("en", "engineFramework", {
    changes: [{ key, kind: "removed", certainty: "unknown" }],
    componentChanges: [
      {
        object: key,
        key: "b".repeat(64),
        component: "column",
        kind: "changed",
      },
    ],
  });
  assert.deepEqual(result.tables[0].rowFilters, ["unknown"]);
  assert.deepEqual(result.tables[1].rowFilters, ["changed"]);
  assert.equal(result.tables[1].rows[0][1], "b".repeat(64));
  const json = JSON.parse(exportProductResult(result, "en", "json").content);
  assert.equal(json.executable, false);
  assert.equal(json.tables[1].rows[0][1], "b".repeat(64));
});

test("standalone framework ledger exposes native failures", () => {
  const result = projectProductResult("en", "engineFramework", {
    kind: "framework-ledger-review",
    matched: 0,
    counts: { FAILED: 1, UNKNOWN_STATE: 1 },
    findings: [
      { code: "FAILED", ordinal: 1 },
      { code: "UNKNOWN_STATE", ordinal: null },
    ],
  });
  assert.ok(
    result.tables.some((t) => t.rows.some((r) => r.includes("FAILED"))),
  );
  assert.ok(
    result.tables.some((t) => t.rows.some((r) => r.includes("UNKNOWN_STATE"))),
  );
});

test("drift review priority is visible without promoting uncertain absence", () => {
  const result = projectProductResult("en", "relationalDrift", {
    changes: [
      {
        key: "a".repeat(64),
        kind: "removed",
        certainty: "unknown",
        priority: "high",
      },
    ],
  });
  assert.deepEqual(result.tables[0].rowFilters, ["unknown"]);
  assert.deepEqual(result.tables[0].rowPriorities, ["high"]);
  const html = render("en", { kind: "product", result }, "a".repeat(32));
  assert.match(html, /data-result-priority="high"/);
  assert.match(html, /<option value="high">/);
  assert.notEqual(result.tables[0].rows[0][1], "removed");
});
