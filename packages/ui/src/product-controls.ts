import { views, type View } from "./product-navigation.js";
import type { Locale } from "./i18n.js";

export const productControls = [
  "selectProject",
  "onboarding",
  "cancelOperation",
  "languagePreference",
  "removeReviewArchive",
  "exportProduct",
  "analyzeSelected",
  "manageCredential",
  "configureSource",
] as const;
export type ProductControl = (typeof productControls)[number];
export function parseProductControl(
  value: unknown,
  nonce: string,
): ProductControl | undefined {
  if (
    !/^[a-f0-9]{32}$/.test(nonce) ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  )
    return;
  const r = value as Record<string, unknown>;
  if (
    Object.keys(r).length !== 2 ||
    !Object.hasOwn(r, "action") ||
    !Object.hasOwn(r, "nonce") ||
    r.nonce !== nonce
  )
    return;
  return productControls.find((a) => a === r.action);
}
export function parseFindingMessage(
  value: unknown,
  nonce: string,
): number | undefined {
  if (
    !/^[a-f0-9]{32}$/.test(nonce) ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  )
    return;
  const r = value as Record<string, unknown>;
  if (
    Object.keys(r).length !== 3 ||
    !["action", "nonce", "index"].every((k) => Object.hasOwn(r, k)) ||
    r.action !== "openFinding" ||
    r.nonce !== nonce ||
    typeof r.index !== "number" ||
    !Number.isSafeInteger(r.index) ||
    r.index < 0 ||
    r.index >= 200
  )
    return;
  return r.index;
}
export const operationPhases = [
  "preparing",
  "provision",
  "execute",
  "restore",
  "dns",
  "connect",
  "running",
  "review",
  "cleanup",
] as const;
export type OperationPhase = (typeof operationPhases)[number];
export function normalizePhase(value: unknown): OperationPhase {
  return operationPhases.find((p) => p === value) ?? "review";
}
export function parseRuntimeProgress(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const r = value as Record<string, unknown>;
  if (
    Object.keys(r).length !== 3 ||
    !operationPhases.some((p) => p === r.phase) ||
    typeof r.checkpoint !== "string" ||
    !/^[a-z-]+(?::[a-z-]+)?$/.test(r.checkpoint) ||
    r.checkpoint.length > 64 ||
    typeof r.records !== "number" ||
    !Number.isSafeInteger(r.records) ||
    r.records < 1 ||
    r.records > 999
  )
    return;
  return {
    phase: normalizePhase(r.phase),
    checkpoint: r.checkpoint,
    records: r.records,
  };
}
export const controlCopy = {
  en: {
    openSource: "Open verified source",
    language: "Language",
    automatic: "Automatic (VS Code)",
    remove: "Remove redacted review copy",
    source: "Source journal JSON filename",
    approval: "Type exact SHA-256 to remove only the reviewed redacted copy",
    preserved: "Original journal preserved",
    checkpoints: "Persisted checkpoints",
    progress: "Current phase",
    preparing: "Preparing operation",
    provision: "Awaiting provisioning approval",
    execute: "Awaiting execution approval",
    restore: "Awaiting independent restore approval",
    dns: "Awaiting DNS approval",
    connect: "Awaiting connection approval",
    running: "Running approved operation",
    review: "Awaiting explicit review",
    cleanup: "Cleanup review",
    removed: "Review copy removed",
    residual:
      "Cancellation does not establish cleanup. Review the run journal before retrying.",
  },
  "es-AR": {
    openSource: "Abrir fuente verificada",
    language: "Idioma",
    automatic: "Automático (VS Code)",
    remove: "Eliminar copia redactada de revisión",
    source: "Nombre JSON del journal original",
    approval:
      "Escribí el SHA-256 exacto para eliminar solo la copia redactada revisada",
    preserved: "Journal original preservado",
    checkpoints: "Checkpoints persistidos",
    progress: "Fase actual",
    preparing: "Preparando operación",
    provision: "Esperando aprobación de aprovisionamiento",
    execute: "Esperando aprobación de ejecución",
    restore: "Esperando aprobación de restauración independiente",
    dns: "Esperando aprobación de DNS",
    connect: "Esperando aprobación de conexión",
    running: "Ejecutando operación aprobada",
    review: "Esperando revisión explícita",
    cleanup: "Revisión de limpieza",
    removed: "Copia de revisión eliminada",
    residual:
      "La cancelación no acredita la limpieza. Revisá el journal antes de reintentar.",
  },
  "pt-BR": {
    openSource: "Abrir fonte verificada",
    language: "Idioma",
    automatic: "Automático (VS Code)",
    remove: "Remover cópia redigida de revisão",
    source: "Nome JSON do journal original",
    approval:
      "Digite o SHA-256 exato para remover somente a cópia redigida revisada",
    preserved: "Journal original preservado",
    checkpoints: "Checkpoints persistidos",
    progress: "Fase atual",
    preparing: "Preparando operação",
    provision: "Aguardando aprovação de provisionamento",
    execute: "Aguardando aprovação de execução",
    restore: "Aguardando aprovação de restauração independente",
    dns: "Aguardando aprovação de DNS",
    connect: "Aguardando aprovação de conexão",
    running: "Executando operação aprovada",
    review: "Aguardando revisão explícita",
    cleanup: "Revisão de limpeza",
    removed: "Cópia de revisão removida",
    residual:
      "O cancelamento não comprova a limpeza. Revise o journal antes de tentar novamente.",
  },
} as const satisfies Record<Locale, Record<string, string>>;

export type NavigationState = { filter: View | "all"; search: string };
export function parseNavigationMessage(
  value: unknown,
  nonce: string,
): NavigationState | undefined {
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
    !["action", "nonce", "filter", "search"].every((k) =>
      Object.hasOwn(r, k),
    ) ||
    r.action !== "rememberNavigation" ||
    r.nonce !== nonce ||
    typeof r.search !== "string" ||
    r.search.length > 120
  )
    return;
  const filter = r.filter === "all" ? "all" : views.find((v) => v === r.filter);
  if (!filter) return;
  return { filter, search: r.search };
}
