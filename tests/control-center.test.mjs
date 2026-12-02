import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { messages, resolveLocale } from "../dist/packages/ui/src/i18n.js";
import {
  acceptsAnalyze,
  escapeHtml,
  render,
} from "../dist/packages/ui/src/panel.js";

const nonce = "a".repeat(32);
test("locale catalogs have identical keys and nonempty localized messages", () => {
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    assert.deepEqual(
      Object.keys(messages(locale)).sort(),
      Object.keys(messages("en")).sort(),
    );
    assert.ok(Object.values(messages(locale)).every(Boolean));
  }
  assert.equal(resolveLocale("auto", "es"), "es-AR");
  assert.equal(resolveLocale("auto", "pt-br"), "pt-BR");
  assert.equal(resolveLocale("en", "es"), "en");
  assert.equal(resolveLocale("auto", "de"), "en");
});
test("bridge rejects forged actions, extra payload and stale nonce", () => {
  assert.equal(acceptsAnalyze({ action: "analyze", nonce }, nonce), true);
  for (const value of [
    null,
    [],
    { action: "execute", nonce },
    { action: "analyze", nonce: "old" },
    { action: "analyze", nonce, root: "/outside" },
  ]) {
    assert.equal(acceptsAnalyze(value, nonce), false);
  }
});
test("untrusted and missing workspace states disable analysis", () => {
  for (const kind of ["blocked", "noFolder", "busy"]) {
    const html = render("es-AR", { kind }, nonce);
    assert.match(html, /id="analyze" type="button" disabled/);
    assert.match(html, /default-src 'none'/);
    assert.match(html, /lang="es-AR"/);
  }
});
test("report output escapes injected metadata and excludes SQL fields", () => {
  const report = {
    migrations: [
      {
        relativePath: '<img src=x onerror="alert(1)">',
        sha256: "abc",
        inspection: { status: "partial", spans: [], sql: "SECRET_CANARY" },
      },
    ],
    totalBytes: 42,
    duplicates: [],
    gaps: [],
  };
  const html = render("en", { kind: "result", report }, nonce);
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("SECRET_CANARY"));
  assert.match(html, /Partial lexical evidence/);
  assert.equal(escapeHtml("<>&"), "&lt;&gt;&amp;");
  assert.throws(
    () => render("en", { kind: "idle" }, 'bad"nonce'),
    /INVALID_NONCE/,
  );
});
test("extension contributes central launcher and trust restriction", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(manifest.main, "./extension.cjs");
  assert.equal(manifest.capabilities.untrustedWorkspaces.supported, "limited");
  assert.equal(
    manifest.contributes.views.persistivo[0].id,
    "persistivo.launcher",
  );
  assert.equal(
    manifest.contributes.commands[0].command,
    "persistivo.openControlCenter",
  );
});
