import type { Locale } from "./i18n.js";
import type { ProjectSelection } from "../../adapters/src/selected-project.js";
export const projectCopy = {
  en: {
    engine: "Declared engine",
    environment: "Environment",
    offline: "Offline review · no source writes",
    source: "Source review · read-only",
    owned: "Owned isolated rehearsal review",
    status: "Configuration status",
    missing: "No configuration found",
    invalid: "Configuration invalid or changed",
    conflict: "Conflicting configurations; choose explicitly",
    configured: "Configuration reviewed",
    candidate: "Candidate version",
    unknown: "Unqualified version",
    next: "Next action",
    analyze: "Analyze selected configuration",
    choose: "Choose project",
    setup: "Configure project",
    review: "Review configuration explicitly",
  },
  "es-AR": {
    engine: "Motor declarado",
    environment: "Entorno",
    offline: "Revisión offline · sin escrituras en origen",
    source: "Revisión de origen · solo lectura",
    owned: "Revisión de ensayo propio y aislado",
    status: "Estado de configuración",
    missing: "No se encontró configuración",
    invalid: "Configuración inválida o modificada",
    conflict: "Configuraciones en conflicto; elegí explícitamente",
    configured: "Configuración revisada",
    candidate: "Versión candidata",
    unknown: "Versión no cualificada",
    next: "Próxima acción",
    analyze: "Analizar configuración seleccionada",
    choose: "Elegir proyecto",
    setup: "Configurar proyecto",
    review: "Revisar configuración explícitamente",
  },
  "pt-BR": {
    engine: "Motor declarado",
    environment: "Ambiente",
    offline: "Revisão offline · sem gravações na origem",
    source: "Revisão da origem · somente leitura",
    owned: "Revisão de ensaio próprio e isolado",
    status: "Estado da configuração",
    missing: "Configuração não encontrada",
    invalid: "Configuração inválida ou alterada",
    conflict: "Configurações em conflito; escolha explicitamente",
    configured: "Configuração revisada",
    candidate: "Versão candidata",
    unknown: "Versão não qualificada",
    next: "Próxima ação",
    analyze: "Analisar configuração selecionada",
    choose: "Escolher projeto",
    setup: "Configurar projeto",
    review: "Revisar configuração explicitamente",
  },
} as const;
export function projectRecommendation(
  project: string | undefined,
  selection: ProjectSelection | undefined,
) {
  if (!project || !selection) return "selectProject" as const;
  if (selection?.status === "configured") return "analyzeSelected" as const;
  if (selection?.status === "invalid" || selection?.status === "conflict")
    return "engineProject" as const;
  return "onboarding" as const;
}

export function environmentKind(
  action: unknown,
): "offline" | "source" | "owned" {
  if (
    [
      "sourceCapture",
      "relationalSource",
      "m9Source",
      "sqliteCatalog",
      "relationalCatalog",
      "catalog",
      "capture",
    ].includes(String(action))
  )
    return "source";
  if (
    [
      "workspaceRehearse",
      "workspaceIndependent",
      "relationalRehearse",
      "workspaceCleanup",
      "relationalCleanup",
      "mongoRehearse",
      "mongoIndependent",
      "sqlServerRehearse",
      "sqlServerIndependent",
      "m9Cleanup",
    ].includes(String(action))
  )
    return "owned";
  return "offline";
}
