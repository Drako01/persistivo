import type { Locale } from "./i18n.js";

type EdgeStatus =
  | "resolved"
  | "forward"
  | "out-of-order"
  | "missing"
  | "ambiguous";
export type GraphNode = { id: number; label: string; digest?: string };
export type GraphEdge = { from: number; to: number | null; status: EdgeStatus };
export type DependencyView = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean;
  kind: "migration" | "catalog";
};
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isHash = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const ordinal = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const statuses: readonly EdgeStatus[] = [
  "resolved",
  "forward",
  "out-of-order",
  "missing",
  "ambiguous",
];
export const graphCopy = {
  en: {
    heading: "Dependency graph",
    before: "Previous catalog dependencies",
    after: "Current catalog dependencies",
    nodes: "Objects or migrations",
    edges: "References",
    from: "From",
    to: "To",
    status: "Status",
    digest: "Object digest",
    missing: "Unresolved",
    truncated:
      "Graph is bounded; review full local evidence for omitted references.",
    legend:
      "Arrows point from dependent to dependency. This is a static review, not execution permission.",
    resolved: "Resolved",
    forward: "Forward reference",
    "out-of-order": "Out of order",
    ambiguous: "Ambiguous",
  },
  "es-AR": {
    heading: "Grafo de dependencias",
    before: "Dependencias del catálogo anterior",
    after: "Dependencias del catálogo actual",
    nodes: "Objetos o migraciones",
    edges: "Referencias",
    from: "Desde",
    to: "Hasta",
    status: "Estado",
    digest: "Digest del objeto",
    missing: "No resuelta",
    truncated:
      "Grafo acotado; revisá la evidencia local completa para las referencias omitidas.",
    legend:
      "Las flechas van del dependiente a su dependencia. Es una revisión estática, no un permiso de ejecución.",
    resolved: "Resuelta",
    forward: "Referencia futura",
    "out-of-order": "Fuera de orden",
    ambiguous: "Ambigua",
  },
  "pt-BR": {
    heading: "Grafo de dependências",
    before: "Dependências do catálogo anterior",
    after: "Dependências do catálogo atual",
    nodes: "Objetos ou migrações",
    edges: "Referências",
    from: "De",
    to: "Para",
    status: "Estado",
    digest: "Digest do objeto",
    missing: "Não resolvida",
    truncated:
      "Grafo limitado; revise a evidência local completa para as referências omitidas.",
    legend:
      "As setas vão do dependente à dependência. É uma revisão estática, não uma autorização de execução.",
    resolved: "Resolvida",
    forward: "Referência futura",
    "out-of-order": "Fora de ordem",
    ambiguous: "Ambígua",
  },
} as const;
/** Only ordinals and hash-bound catalog identifiers may leave the native review. */
export function dependencyView(value: unknown): DependencyView | undefined {
  const outer = record(value),
    r = record(outer.report ?? value),
    snapshot = record(r.snapshot ?? r);
  const objects = list(snapshot.objects);
  const graph: DependencyView = {
    nodes: [],
    edges: [],
    truncated: false,
    kind: objects.length ? "catalog" : "migration",
  };
  if (objects.length) {
    const ids = new Map<string, number>();
    for (const raw of objects.slice(0, 40)) {
      const o = record(raw);
      if (!isHash(o.key) || ids.has(o.key)) continue;
      const id = graph.nodes.length + 1;
      ids.set(o.key, id);
      graph.nodes.push({ id, label: "T" + id, digest: o.key });
    }
    graph.truncated = objects.length > 40;
    const all = new Set(
      objects
        .slice(0, 1000)
        .map((o) => record(o).key)
        .filter(isHash),
    );
    for (const raw of objects.slice(0, 40)) {
      const o = record(raw),
        from = isHash(o.key) ? ids.get(o.key) : undefined;
      if (from === undefined) continue;
      for (const target of list(o.dependencies).slice(0, 256)) {
        if (!isHash(target)) continue;
        if (graph.edges.length >= 120) {
          graph.truncated = true;
          break;
        }
        const to = ids.get(target);
        if (to === undefined && all.has(target)) {
          graph.truncated = true;
          continue;
        }
        graph.edges.push({
          from,
          to: to ?? null,
          status: to === undefined ? "missing" : "resolved",
        });
      }
    }
    // Unresolved PostgreSQL catalog references must remain visible in the
    // accessible edge list even when no valid graph target can be asserted.
    const issues = list(snapshot.dependencyIssues ?? r.dependencyIssues);
    for (const raw of issues.slice(0, 120)) {
      const issue = record(raw);
      if (!isHash(issue.from) || !isHash(issue.to)) continue;
      const from = ids.get(issue.from);
      if (from === undefined) {
        if (all.has(issue.from)) graph.truncated = true;
        continue;
      }
      if (graph.edges.length >= 120) {
        graph.truncated = true;
        break;
      }
      const status =
        issue.status === "missing-table"
          ? "missing"
          : issue.status === "missing-column" ||
              issue.status === "unvalidated-target"
            ? "ambiguous"
            : null;
      if (!status) continue;
      graph.edges.push({ from, to: null, status });
    }
    graph.truncated ||= issues.length > 120;
  } else {
    const dependencies = record(r.dependencyAssessment ?? r.dependencies),
      refs = list(dependencies.edges),
      nodes = list(dependencies.nodes).filter(ordinal);
    if (!refs.length && !nodes.length) return;
    const ids = new Set<number>(nodes.slice(0, 40));
    graph.truncated = new Set(nodes).size > 40;
    for (const raw of refs.slice(0, 120)) {
      const e = record(raw),
        status = statuses.find((x) => x === (e.kind ?? e.status));
      if (!ordinal(e.from) || !status || (e.to !== null && !ordinal(e.to)))
        continue;
      const to = ordinal(e.to) ? e.to : null;
      const additions = [
        ...new Set([e.from, ...(to === null ? [] : [to])]),
      ].filter((x) => !ids.has(x));
      if (ids.size + additions.length > 40) {
        graph.truncated = true;
        continue;
      }
      for (const id of additions) ids.add(id);
      graph.edges.push({ from: e.from, to, status });
    }
    graph.nodes = [...ids]
      .sort((a, b) => a - b)
      .map((id) => ({ id, label: String(id) }));
    graph.truncated ||= refs.length > 120;
  }
  return graph.nodes.length ? graph : undefined;
}
export function renderDependencyView(
  locale: Locale,
  graph: DependencyView,
  escape: (s: string) => string,
  role?: "before" | "after",
) {
  const t = graphCopy[locale],
    nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const heading = role ? t[role] : t.heading;
  const arrow = role ? "dependency-arrow-" + role : "dependency-arrow";
  const columns = 4,
    width = 640,
    height = Math.max(100, Math.ceil(graph.nodes.length / columns) * 90 + 20);
  const positions = new Map(
    graph.nodes.map((n, i) => [
      n.id,
      { x: 70 + (i % columns) * 160, y: 45 + Math.floor(i / columns) * 90 },
    ]),
  );
  const paths = graph.edges
    .map((e) => {
      const a = positions.get(e.from),
        b = e.to === null ? undefined : positions.get(e.to);
      if (!a || !b) return "";
      if (e.from === e.to)
        return (
          '<path d="M ' +
          (a.x + 25) +
          " " +
          a.y +
          " C " +
          (a.x + 65) +
          " " +
          (a.y - 50) +
          " " +
          (a.x - 65) +
          " " +
          (a.y - 50) +
          " " +
          (a.x - 25) +
          " " +
          a.y +
          '" class="graph-edge" marker-end="url(#' +
          arrow +
          ')"/>'
        );
      const dx = b.x - a.x,
        dy = b.y - a.y,
        len = Math.hypot(dx, dy),
        ux = dx / len,
        uy = dy / len;
      return (
        '<line x1="' +
        (a.x + ux * 25) +
        '" y1="' +
        (a.y + uy * 25) +
        '" x2="' +
        (b.x - ux * 30) +
        '" y2="' +
        (b.y - uy * 30) +
        '" class="graph-edge' +
        (e.status !== "resolved" ? " graph-unresolved" : "") +
        '" marker-end="url(#' +
        arrow +
        ')"/>'
      );
    })
    .join("");
  const nodes = graph.nodes
    .map((n) => {
      const p = positions.get(n.id)!;
      return (
        '<g><rect x="' +
        (p.x - 29) +
        '" y="' +
        (p.y - 17) +
        '" width="58" height="34" rx="6" class="graph-node"/><text x="' +
        p.x +
        '" y="' +
        (p.y + 5) +
        '" text-anchor="middle">' +
        escape(n.label) +
        "</text></g>"
      );
    })
    .join("");
  const table = graph.edges
    .map(
      (e) =>
        "<tr><td>" +
        escape(nodeById.get(e.from)?.label ?? "—") +
        "</td><td>" +
        escape(e.to === null ? "—" : (nodeById.get(e.to)?.label ?? "—")) +
        "</td><td>" +
        escape(t[e.status]) +
        "</td></tr>",
    )
    .join("");
  const identities =
    graph.kind === "catalog"
      ? '<table><thead><tr><th scope="col">' +
        escape(t.nodes) +
        '</th><th scope="col">' +
        escape(t.digest) +
        "</th></tr></thead><tbody>" +
        graph.nodes
          .map(
            (n) =>
              "<tr><td>" +
              escape(n.label) +
              "</td><td><code>" +
              escape(n.digest ?? "—") +
              "</code></td></tr>",
          )
          .join("") +
        "</tbody></table>"
      : "";
  return (
    '<section class="dependency-view"><h3>' +
    escape(heading) +
    "</h3><p>" +
    escape(t.legend) +
    '</p><div class="table" tabindex="0" role="region" aria-label="' +
    escape(heading) +
    '"><svg aria-hidden="true" focusable="false" viewBox="0 0 ' +
    width +
    " " +
    height +
    '" class="dependency-graph"><defs><marker id="' +
    arrow +
    '" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill="currentColor"/></marker></defs>' +
    paths +
    nodes +
    '</svg><table><thead><tr><th scope="col">' +
    escape(t.from) +
    '</th><th scope="col">' +
    escape(t.to) +
    '</th><th scope="col">' +
    escape(t.status) +
    "</th></tr></thead><tbody>" +
    table +
    "</tbody></table>" +
    identities +
    "</div>" +
    (graph.truncated ? "<p>" + escape(t.truncated) + "</p>" : "") +
    "</section>"
  );
}
