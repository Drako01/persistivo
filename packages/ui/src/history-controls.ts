import type { ProductResult } from "./product-result.js";
export const historyCopy = {
  en: {
    journal: "Review journal",
    evidence: "Review evidence",
    review: "Open run review",
    outcome: "Claimed outcome",
    state: "Journal state",
    terminal: "Terminal",
    pending: "Pending",
    corrupt: "Corrupt",
    unknown: "Unknown",
    completed: "Completed",
    interrupted: "Interrupted",
    cleanupPending: "Cleanup pending",
  },
  "es-AR": {
    journal: "Revisar journal",
    evidence: "Revisar evidencia",
    review: "Abrir revisión de ejecución",
    outcome: "Resultado declarado",
    state: "Estado del journal",
    terminal: "Terminal",
    pending: "Pendiente",
    corrupt: "Corrupto",
    unknown: "Desconocido",
    completed: "Completado",
    interrupted: "Interrumpido",
    cleanupPending: "Limpieza pendiente",
  },
  "pt-BR": {
    journal: "Revisar journal",
    evidence: "Revisar evidência",
    review: "Abrir revisão de execução",
    outcome: "Resultado declarado",
    state: "Estado do journal",
    terminal: "Terminal",
    pending: "Pendente",
    corrupt: "Corrompido",
    unknown: "Desconhecido",
    completed: "Concluído",
    interrupted: "Interrompido",
    cleanupPending: "Limpeza pendente",
  },
} as const;
export function parseHistoryMessage(
  value: unknown,
  nonce: string,
): { index: number; kind: "journal" | "evidence" } | undefined {
  if (
    !/^[a-f0-9]{32}$/.test(nonce) ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  )
    return;
  const r = value as Record<string, unknown>;
  if (
    Object.keys(r).length !== 4 ||
    !["action", "nonce", "index", "kind"].every((k) => Object.hasOwn(r, k)) ||
    r.action !== "reviewHistory" ||
    r.nonce !== nonce ||
    typeof r.index !== "number" ||
    !Number.isSafeInteger(r.index) ||
    r.index < 0 ||
    r.index >= 100 ||
    (r.kind !== "journal" && r.kind !== "evidence")
  )
    return;
  return { index: r.index, kind: r.kind };
}
export function historyTarget(
  result: ProductResult,
  index: number,
  kind: "journal" | "evidence",
) {
  if (
    result.action !== "relationalHistory" &&
    result.action !== "runtimeHistory"
  )
    return;
  const row = result.tables.find((t) => t.historyLinked)?.rows[index];
  if (
    !row ||
    typeof row[0] !== "string" ||
    !/^[a-f0-9]{32}$/.test(row[0]) ||
    (kind === "evidence" && row[4] !== true)
  )
    return;
  const action =
    result.action === "relationalHistory"
      ? kind === "journal"
        ? "relationalJournal"
        : "relationalEvidence"
      : kind === "journal"
        ? "runtimeJournal"
        : "runtimeEvidence";
  return { action, runId: row[0] } as const;
}
