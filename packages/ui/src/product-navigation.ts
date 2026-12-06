import type { OperationAction } from "./actions.js";
import { operationGroups } from "./operation-groups.js";
import type { Locale } from "./i18n.js";

export const views = [
  "overview",
  "migrations",
  "schema",
  "environments",
  "rehearsal",
  "integrity",
  "recovery",
  "evidence",
  "settings",
] as const;
export type View = (typeof views)[number];
const labels: Record<Locale, readonly string[]> = {
  en: [
    "Overview",
    "Migrations",
    "Schema",
    "Environments",
    "Rehearsal",
    "Integrity",
    "Recovery",
    "Evidence",
    "Settings",
  ],
  "es-AR": [
    "Resumen",
    "Migraciones",
    "Esquema",
    "Entornos",
    "Ensayo",
    "Integridad",
    "Recuperación",
    "Evidencia",
    "Configuración",
  ],
  "pt-BR": [
    "Visão geral",
    "Migrações",
    "Esquema",
    "Ambientes",
    "Ensaio",
    "Integridade",
    "Recuperação",
    "Evidências",
    "Configurações",
  ],
};
export function viewLabel(locale: Locale, view: View): string {
  return labels[locale][views.indexOf(view)]!;
}
const dedicated: Partial<Record<OperationAction, View>> = {
  engineCapabilities: "environments",
  runtimePreflight: "environments",
  sourceCapture: "environments",
  relationalSource: "environments",
  sqliteCatalog: "environments",
  integrity: "integrity",
  typedMigration: "integrity",
  typedReview: "integrity",
  recovery: "recovery",
  independentPlan: "recovery",
  independentReview: "recovery",
  workspaceRecoveryPlan: "recovery",
  workspaceIndependent: "recovery",
  workspaceRecoveryReview: "recovery",
  workspaceIndependentReview: "recovery",
  workspaceCleanup: "recovery",
  relationalCleanup: "recovery",
  m9Cleanup: "recovery",
  m9RestoreReview: "recovery",
  m9Source: "environments",
  mongoIndependent: "recovery",
  sqlServerIndependent: "recovery",
  projectReview: "settings",
  projectPortfolio: "settings",
  retentionReview: "settings",
  policyReview: "settings",
  enginePolicy: "settings",
  enterprisePolicy: "settings",
  enterpriseHarnessConfig: "settings",
};
export function actionView(action: OperationAction): View {
  if (action === "analyze") return "overview";
  const specific = dedicated[action];
  if (specific) return specific;
  const group = operationGroups.find((g) => g.actions.includes(action))?.label;
  switch (group) {
    case "groupMigrations":
      return "migrations";
    case "groupSchema":
      return "schema";
    case "groupRehearsal":
      return "rehearsal";
    case "groupEvidence":
    case "groupRelease":
      return "evidence";
    default:
      throw Error("UNMAPPED_ACTION");
  }
}
export function navigationCopy(locale: Locale) {
  return (
    {
      en: {
        onboarding: "Configure a project",
        nav: "Control Center sections",
        all: "All operations",
        search: "Filter operations",
        empty: "No matching operations",
        cancel: "Cancel operation",
        cancelling: "Cancellation requested; awaiting safe completion.",
        project: "Active project",
        unselected: "Not selected",
      },
      "es-AR": {
        onboarding: "Configurar un proyecto",
        nav: "Secciones del Control Center",
        all: "Todas las operaciones",
        search: "Filtrar operaciones",
        empty: "Sin operaciones coincidentes",
        cancel: "Cancelar operación",
        cancelling: "Cancelación solicitada; esperando finalización segura.",
        project: "Proyecto activo",
        unselected: "Sin seleccionar",
      },
      "pt-BR": {
        onboarding: "Configurar um projeto",
        nav: "Seções da central de controle",
        all: "Todas as operações",
        search: "Filtrar operações",
        empty: "Nenhuma operação correspondente",
        cancel: "Cancelar operação",
        cancelling: "Cancelamento solicitado; aguardando conclusão segura.",
        project: "Projeto ativo",
        unselected: "Não selecionado",
      },
    } as const
  )[locale];
}

const descriptions: Record<Locale, readonly string[]> = {
  en: [
    "Start with offline analysis or create a configuration for your project.",
    "Review migration order, risks, framework manifests and applied ledgers.",
    "Review source metadata, schema changes and dependency relationships.",
    "Check engine capabilities and inspect explicitly authorized read-only sources.",
    "Review exact plans before running an owned, isolated rehearsal.",
    "Inspect declared invariants and verified observations; unknown is not pass.",
    "Review rollback, independent restore and cleanup ownership.",
    "Review local reports, execution history and release qualification separately.",
    "Choose project, language, policy and retention controls.",
  ],
  "es-AR": [
    "Comenzá con el análisis offline o configurá tu proyecto.",
    "Revisá el orden, riesgos, manifiestos y registros de migraciones.",
    "Revisá metadatos, cambios de esquema y dependencias.",
    "Consultá capacidades e inspeccioná fuentes de solo lectura autorizadas.",
    "Revisá el plan exacto antes de ensayar en un entorno propio y aislado.",
    "Inspeccioná invariantes y observaciones; lo desconocido no aprueba.",
    "Revisá rollback, restauración independiente y titularidad para limpieza.",
    "Consultá informes, historial y cualificación de release por separado.",
    "Elegí proyecto, idioma, políticas y controles de retención.",
  ],
  "pt-BR": [
    "Comece pela análise offline ou configure seu projeto.",
    "Revise ordem, riscos, manifestos e registros de migração.",
    "Revise metadados, alterações de esquema e dependências.",
    "Consulte capacidades e inspecione fontes somente leitura autorizadas.",
    "Revise o plano exato antes de ensaiar em ambiente próprio e isolado.",
    "Inspecione invariantes e observações; desconhecido não aprova.",
    "Revise rollback, restauração independente e propriedade para limpeza.",
    "Consulte relatórios, histórico e qualificação de release separadamente.",
    "Escolha projeto, idioma, políticas e controles de retenção.",
  ],
};
export function viewDescription(locale: Locale, view: View) {
  return descriptions[locale][views.indexOf(view)]!;
}
