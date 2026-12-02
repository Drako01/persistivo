import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { render } from "../dist/packages/ui/src/panel.js";
import { panelBrandStyles } from "../dist/packages/ui/src/panel-brand.js";

const luminance = (hex) => {
  const rgb = hex.match(/[a-f\d]{2}/gi).map((part) => {
    const channel = Number.parseInt(part, 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
};

test("brand text and action pairs meet normal-text AA contrast with canonical tokens", async () => {
  const { colors } = JSON.parse(
    await readFile(new URL("../branding/tokens.json", import.meta.url), "utf8"),
  );
  for (const [foreground, background] of [
    ["white", "forest"],
    ["forest", "mint"],
    ["white", "lightMint"],
  ]) {
    const values = [
      luminance(colors[foreground]),
      luminance(colors[background]),
    ];
    assert.ok(
      (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05) >= 4.5,
    );
    for (const name of [foreground, background])
      assert.ok(panelBrandStyles.includes(colors[name]));
  }
});

test("all locales load scoped branding inside the nonce-protected stylesheet", () => {
  const nonce = "a".repeat(32);
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const html = render(locale, { kind: "idle" }, nonce);
    const style = html.match(/<style nonce="([a-f\d]+)">([\s\S]*?)<\/style>/);
    assert.equal(style[1], nonce);
    assert.ok(style[2].includes(panelBrandStyles));
    assert.ok(style[2].indexOf(panelBrandStyles) > style[2].indexOf("button{"));
    assert.match(html, /<body class="persistivo-app">/);
    assert.match(html, /<svg class="brand-mark"[^>]*aria-hidden="true"/);
    assert.equal((html.match(/class="next-action"/g) ?? []).length, 1);
    assert.ok(!html.includes("https://"));
    assert.ok(!html.includes("'unsafe-inline'"));
  }
});

test("brand styling preserves light and high-contrast theme hooks and keyboard focus", () => {
  for (const theme of [
    "vscode-light",
    "vscode-high-contrast",
    "vscode-high-contrast-light",
  ])
    assert.ok(panelBrandStyles.includes(".persistivo-app." + theme));
  assert.match(panelBrandStyles, /@media \(forced-colors: active\)/);
  assert.match(
    panelBrandStyles,
    /:focus-visible\s*\{[^}]*var\(--vscode-focusBorder/,
  );
  assert.match(
    panelBrandStyles,
    /--persistivo-accent: var\(--vscode-button-background\)/,
  );
  assert.ok(!panelBrandStyles.includes("!important"));
  const html = render("en", { kind: "busy" }, "a".repeat(32));
  assert.match(html, /data-action="cancelOperation"/);
  assert.match(html, /id="analyze" type="button" disabled/);
});
