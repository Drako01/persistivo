// Brand accents are independent of editor action colors; semantic states and
// high-contrast modes continue to follow the user's accessibility theme.
export const panelBrandStyles = `
body.persistivo-app {
  --persistivo-forest: #112B2C;
  --persistivo-mint: #66E0B5;
  --persistivo-gold: #F6C66B;
  --persistivo-light-mint: #14765C;
  --persistivo-light-amber: #945B05;
  --persistivo-paper: #F2F7F5;
  --persistivo-white: #F5FBF8;
  --persistivo-accent: var(--persistivo-mint);
  --persistivo-on-accent: var(--persistivo-forest);
  --persistivo-border: var(--vscode-panel-border, #47645D);
  font-family: var(--vscode-font-family, "Segoe UI", sans-serif);
  font-size: var(--vscode-font-size, 13px);
}
body.persistivo-app.vscode-light {
  --persistivo-accent: var(--persistivo-light-mint);
  --persistivo-on-accent: var(--persistivo-white);
}
.persistivo-app header {
  border: 0;
  border-top: 3px solid var(--persistivo-mint);
  border-radius: 8px;
  padding: clamp(16px, 3vw, 32px);
  background: var(--persistivo-forest);
  color: var(--persistivo-white);
}
.persistivo-app .brand-name {
  display: flex;
  align-items: center;
  gap: 12px;
  font: 600 20px Inter, "Segoe UI", Arial, sans-serif;
  letter-spacing: .02em;
}
.persistivo-app .brand-mark { width: 36px; height: 36px; flex: 0 0 36px; }
.persistivo-app header .mode { border-color: var(--persistivo-gold); }
.persistivo-app header .stats div {
  border: 0;
  border-left: 1px solid #47645D;
  border-radius: 0;
}
.persistivo-app header dd { font-size: 14px; line-height: 1.5; }
.persistivo-app button {
  font: inherit;
  background: var(--vscode-button-secondaryBackground, transparent);
  color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
  border-color: var(--persistivo-border);
}
.persistivo-app button:hover {
  background: var(--vscode-button-secondaryHoverBackground, var(--vscode-list-hoverBackground));
}
.persistivo-app header button {
  color: var(--persistivo-white);
  background: var(--persistivo-forest);
  border-color: var(--persistivo-mint);
}
.persistivo-app header button:hover {
  background: var(--persistivo-light-mint);
}
.persistivo-app #analyze,
.persistivo-app nav button[aria-pressed=true] {
  background: var(--persistivo-accent);
  color: var(--persistivo-on-accent);
  border-color: var(--persistivo-accent);
}
.persistivo-app header button.next-action {
  background: var(--persistivo-mint);
  color: var(--persistivo-forest);
}
.persistivo-app nav button[aria-pressed=true] { outline: none; font-weight: 600; }
.persistivo-app button:hover:not(:disabled) { text-decoration: underline; }
.persistivo-app nav button[aria-pressed=true]:focus-visible,
.persistivo-app :focus-visible {
  outline: 2px solid var(--vscode-focusBorder, var(--persistivo-accent));
  outline-offset: 3px;
}
.persistivo-app .operation-group,
.persistivo-app .settings-group {
  border: 0;
  border-top: 1px solid var(--persistivo-border);
  border-radius: 0;
  padding: 20px 0;
}
.persistivo-app .operation-group .actions { align-items: flex-start; }
.persistivo-app.vscode-high-contrast,
.persistivo-app.vscode-high-contrast-light {
  --persistivo-accent: var(--vscode-button-background);
  --persistivo-on-accent: var(--vscode-button-foreground);
  --persistivo-border: var(--vscode-contrastBorder, var(--vscode-foreground));
}
.persistivo-app.vscode-high-contrast header,
.persistivo-app.vscode-high-contrast-light header {
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
  border: 1px solid var(--persistivo-border);
}
.persistivo-app.vscode-high-contrast header button,
.persistivo-app.vscode-high-contrast-light header button {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border-color: var(--persistivo-border);
}
@media (forced-colors: active) {
  .persistivo-app header { background: Canvas; color: CanvasText; border: 1px solid CanvasText; }
  .persistivo-app button { forced-color-adjust: auto; }
}
`;

// Canonical symbol geometry from branding/BRAND_GUIDELINES.md, not a status icon.
export const panelBrandMark =
  '<svg class="brand-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
  '<rect x="2" y="2" width="96" height="96" rx="22" fill="#112B2C"/>' +
  '<g fill="none" stroke="#66E0B5" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M14 37 42 20 70 37 42 54Z M14 51 42 68 70 51 M14 65 42 82 70 65"/>' +
  '</g><path d="M66 26H82V42 M82 26 62 46" fill="none" stroke="#F6C66B" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
