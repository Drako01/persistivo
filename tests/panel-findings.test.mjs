import assert from "node:assert/strict";
import { test } from "node:test";
import { render } from "../dist/packages/ui/src/panel.js";
import { discover } from "../dist/packages/adapters/src/discovery.js";
import { realpath } from "node:fs/promises";
test("central panel includes localized findings and bounded source locations", async () => {
  const report = await discover(await realpath("fixtures"), "migrations", "16");
  for (const [locale, heading] of [
    ["en", "Static findings"],
    ["es-AR", "Hallazgos estáticos"],
    ["pt-BR", "Achados estáticos"],
  ]) {
    const html = render(locale, { kind: "result", report }, "a".repeat(32));
    assert.ok(html.includes(heading));
    assert.ok(!html.includes("SECRET_CANARY"));
  }
});
test("finding table is bounded and escapes local names", async () => {
  const report = await discover(await realpath("fixtures"), "migrations", "16");
  const file = report.migrations[0];
  file.relativePath = "<script>SECRET</script>";
  file.findings = Array.from({ length: 201 }, () => ({
    id: "DDL-001",
    severity: "critical",
    line: 1,
    column: 1,
  }));
  const html = render("en", { kind: "result", report }, "a".repeat(32));
  assert.match(html, /First 200 findings shown/);
  assert.ok(!html.includes("<script>SECRET</script>"));
  assert.equal((html.match(/<td>DDL-001<\/td>/g) ?? []).length, 200);
});
