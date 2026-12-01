import type { discover } from "../../adapters/src/discovery.js";
import { messages, type Locale } from "./i18n.js";

export type Report = Awaited<ReturnType<typeof discover>>;
export type State =
  | { kind: "idle" | "blocked" | "noFolder" | "busy" | "failed" | "changed" }
  | { kind: "result"; report: Report };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]!);
}

export function acceptsAnalyze(value: unknown, nonce: string): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length === 2 && record.action === "analyze" && record.nonce === nonce;
}

export function render(locale: Locale, state: State, nonce: string): string {
  if (!/^[a-f0-9]{32}$/.test(nonce)) throw new Error("INVALID_NONCE");
  const t = messages(locale);
  const e = escapeHtml;
  const status = state.kind === "result" ? t.partial : t[state.kind];
  const disabled = ["blocked", "noFolder", "busy"].includes(state.kind);
  const report = state.kind === "result" ? state.report : undefined;
  const stats = report ? '<dl class="stats">' + [
    [t.files, report.migrations.length],
    [t.bytes, report.totalBytes],
    [t.duplicates, report.duplicates.length],
    [t.gaps, report.gaps.length],
    [t.criticalRisks, report.analysis?.severity.critical ?? 0],
    [t.highRisks, report.analysis?.severity.high ?? 0],
    [t.unknownFiles, report.analysis?.unknownFiles ?? 0],
  ].map(([label, count]) => '<div><dt>' + e(String(label)) + '</dt><dd>' + Number(count).toLocaleString(locale) + '</dd></div>').join("") + '</dl>' : "";
  const rows = report?.migrations.map((file) => {
    const label = file.inspection.status === "partial" ? t.partialState : t[file.inspection.status];
    return "<tr><td>" + e(file.relativePath) + "</td><td><code>" + e(file.sha256) + "</code></td><td>" +
      e(label) + "</td><td>" + file.inspection.spans.length + "</td></tr>";
  }).join("") ?? "";
  const table = report ? '<section><h2>' + e(t.files) + '</h2>' +
    (rows ? '<div class="table" tabindex="0" role="region" aria-label="' + e(t.files) + '"><table><thead><tr>' +
      [t.path,t.hash,t.inspection,t.spans].map((label) => '<th scope="col">' + e(label) + '</th>').join("") +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p>' + e(t.empty) + '</p>') + '</section>' : "";
  const findings = report?.migrations.flatMap(file => (file.findings ?? []).map(f => ({ file: file.relativePath, f }))) ?? [];
  const findingRows = findings.slice(0, 200).map(({file,f}) => '<tr><td>' + e(file) + '</td><td>' + e(f.id) + '</td><td>' + e(t[f.severity]) + '</td><td>' + f.line + ':' + f.column + '</td></tr>').join("");
  const detail = report ? '<section><h2>' + e(t.findings) + '</h2>' + (findingRows ?
    '<div class="table" tabindex="0" role="region" aria-label="' + e(t.findings) + '"><table><thead><tr>' +
    [t.path,t.rule,t.severity,t.location].map(label => '<th scope="col">' + e(label) + '</th>').join("") +
    '</tr></thead><tbody>' + findingRows + '</tbody></table></div>' : '<p>' + e(t.noFindings) + '</p>') +
    (findings.length > 200 ? '<p>' + e(t.detailsLimit) + '</p>' : '') + '</section>' : "";
  return '<!doctype html><html lang="' + locale + '"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-' + nonce +
    '\'; script-src \'nonce-' + nonce + '\'; base-uri \'none\'; form-action \'none\'">' +
    '<title>Persistivo — ' + e(t.title) + '</title><style nonce="' + nonce + '">' +
    ' *{box-sizing:border-box} body{margin:0;padding:clamp(12px,4vw,40px);font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background)} main{max-width:1100px;margin:auto;min-width:0} header{border-bottom:1px solid var(--vscode-panel-border);padding-bottom:20px} h1{font-size:clamp(24px,4vw,32px);margin:10px 0} h2{font-size:18px} p{line-height:1.6} .mode{border-left:3px solid #14765C;padding-left:10px} section{margin-top:24px;padding:16px;border:1px solid var(--vscode-panel-border);border-radius:8px} button{min-height:36px;padding:8px 16px;max-width:100%;white-space:normal;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:1px solid transparent;border-radius:4px;cursor:pointer} button:hover{background:var(--vscode-button-hoverBackground)} button:disabled{opacity:.65;cursor:default} :focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:3px} .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:12px} .stats div{border:1px solid var(--vscode-panel-border);padding:12px;border-radius:8px} dd{margin:6px 0;font-size:24px} .table{overflow:auto} table{width:100%;border-collapse:collapse;text-align:left} th,td{padding:8px;border-bottom:1px solid var(--vscode-panel-border);overflow-wrap:anywhere} code{font-family:var(--vscode-editor-font-family);overflow-wrap:anywhere}' +
    '</style></head><body><main><header><strong>Persistivo</strong><h1>' + e(t.title) + '</h1><p>' + e(t.tagline) +
    '</p><p class="mode">' + e(t.offline) + '</p></header><section aria-live="polite"><h2>' + e(status) +
    '</h2><p>' + e(t.unknown) + '</p><button id="analyze" type="button"' + (disabled ? ' disabled' : '') + '>' +
    e(report ? t.retry : t.analyze) + '</button></section>' + stats + table + detail +
    '</main><script nonce="' + nonce + '">const api=acquireVsCodeApi();document.getElementById("analyze").addEventListener("click",()=>{api.postMessage({action:"analyze",nonce:"' + nonce + '"});});</script></body></html>';
}
