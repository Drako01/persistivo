import { presentMetadata, type Metadata } from "./metadata-view.js";
import { operationActions } from "./actions.js";
import {
  localizeProductResult,
  type ProductResult,
  type Cell,
} from "./product-result.js";
import { graphCopy } from "./dependency-view.js";
import { messages, type Locale } from "./i18n.js";
export type ResultFormat = "json" | "markdown" | "junit";
export function metadataSummary(
  metadata: Metadata,
  locale: Locale,
): ProductResult | undefined {
  const action = operationActions.find((a) => a === metadata.kind);
  if (!action) return;
  const t = messages(locale);
  return {
    locale,
    action,
    tables: [],
    metrics: presentMetadata(metadata).map(
      ({ label, value }) => [t[label], value] as const,
    ),
  };
}
const md = (v: Cell) =>
  String(v)
    .replace(/[\r\n\t]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\\|*_\x60\[\]]/g, "\\$&");
export const exportCopy = {
  en: {
    export: "Preview redacted summary",
    format: "Summary format",
    filter: "Filter result rows",
    facet: "Severity or drift category",
    all: "All categories",
    facets: {
      critical: "Critical",
      high: "High",
      medium: "Medium",
      low: "Low",
      info: "Informational",
      added: "Added",
      removed: "Removed",
      changed: "Changed",
      unknown: "Uncertain",
    },
    empty: "No matching result rows",
    notice:
      "Display summary only; not complete evidence or release authorization.",
  },
  "es-AR": {
    export: "Previsualizar resumen redactado",
    format: "Formato del resumen",
    filter: "Filtrar filas de resultados",
    facet: "Severidad o categoría de drift",
    all: "Todas las categorías",
    facets: {
      critical: "Crítica",
      high: "Alta",
      medium: "Media",
      low: "Baja",
      info: "Informativa",
      added: "Agregado",
      removed: "Eliminado",
      changed: "Modificado",
      unknown: "Incierto",
    },
    empty: "No hay filas coincidentes",
    notice:
      "Solo resumen de pantalla; no constituye evidencia completa ni autorización de release.",
  },
  "pt-BR": {
    export: "Visualizar resumo redigido",
    format: "Formato do resumo",
    filter: "Filtrar linhas de resultados",
    facet: "Severidade ou categoria de drift",
    all: "Todas as categorias",
    facets: {
      critical: "Crítica",
      high: "Alta",
      medium: "Média",
      low: "Baixa",
      info: "Informativa",
      added: "Adicionado",
      removed: "Removido",
      changed: "Alterado",
      unknown: "Incerto",
    },
    empty: "Nenhuma linha correspondente",
    notice:
      "Somente resumo de tela; não constitui evidência completa nem autorização de release.",
  },
} as const;
/** Takes the same bounded projection already displayed, never native reports or approval payloads. */
export function exportProductResult(
  input: ProductResult,
  locale: Locale,
  format: ResultFormat,
) {
  const result = localizeProductResult(input, locale),
    t = exportCopy[locale],
    g = graphCopy[locale],
    m = messages(locale);
  const projection = {
    schemaVersion: 1,
    kind: "product-display-summary",
    release: "INCONCLUSIVE",
    executable: false,
    notice: t.notice,
    action: result.action,
    metrics: result.metrics,
    tables: result.tables,
    graph: result.graph ?? null,
    ...(result.catalogGraphs ? { catalogGraphs: result.catalogGraphs } : {}),
  };
  if (format === "json")
    return {
      language: "json",
      content: JSON.stringify(projection, null, 2) + "\n",
    };
  if (format === "junit") {
    // Display summaries are not assertions. Every displayed row is skipped; release remains fail-closed.
    const count =
        result.metrics.length +
        result.tables.reduce((sum, x) => sum + x.rows.length, 0),
      cases = Array.from(
        { length: count },
        (_, i) =>
          '<testcase classname="persistivo.summary.unverified" name="display-' +
          (i + 1) +
          '"><skipped message="Display-only observation"/></testcase>',
      ).join("");
    return {
      language: "xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="persistivo.display-summary" tests="' +
        (count + 1) +
        '" skipped="' +
        count +
        '" failures="0" errors="1">' +
        cases +
        '<testcase classname="persistivo.gate" name="release"><error message="Display summary cannot certify release"/></testcase></testsuite>\n',
    };
  }
  const table = (
    columns: readonly string[],
    rows: readonly (readonly Cell[])[],
  ) =>
    [
      "| " + columns.map(md).join(" | ") + " |",
      "| " + columns.map(() => "---").join(" | ") + " |",
      ...rows.map((r) => "| " + r.map(md).join(" | ") + " |"),
    ].join("\n");
  const parts = [
    "# Persistivo — " + md(result.action),
    t.notice,
    "Release: INCONCLUSIVE",
    table([m.metadata, graphCopy[locale].status], result.metrics),
  ];
  for (const x of result.tables) {
    parts.push("## " + md(x.title), table(x.columns, x.rows));
    if (x.truncated) parts.push(t.notice);
  }
  const graphs = [
    ...(result.graph ? [{ heading: g.heading, graph: result.graph }] : []),
    ...(result.catalogGraphs ?? []).map(({ role, graph }) => ({
      heading: g[role],
      graph,
    })),
  ];
  for (const { heading, graph } of graphs) {
    const nodes = new Map(graph.nodes.map((n) => [n.id, n.label]));
    parts.push(
      "## " + heading,
      table(
        [g.from, g.to, g.status],
        graph.edges.map((e) => [
          nodes.get(e.from) ?? "—",
          e.to === null ? "—" : (nodes.get(e.to) ?? "—"),
          g[e.status],
        ]),
      ),
    );
    if (graph.truncated) parts.push(g.truncated);
  }
  return { language: "markdown", content: parts.join("\n\n") + "\n" };
}
