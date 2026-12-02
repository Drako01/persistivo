import type { OperationAction } from "./actions.js";
import { operationGroups } from "./operation-groups.js";
import type { Locale } from "./i18n.js";

export const views = ["overview","migrations","schema","environments","rehearsal","integrity","recovery","evidence","settings"] as const;
export type View = typeof views[number];
const labels: Record<Locale, readonly string[]> = {
 en:["Overview","Migrations","Schema","Environments","Rehearsal","Integrity","Recovery","Evidence","Settings"],
 "es-AR":["Resumen","Migraciones","Esquema","Entornos","Ensayo","Integridad","Recuperación","Evidencia","Configuración"],
 "pt-BR":["Visão geral","Migrações","Esquema","Ambientes","Ensaio","Integridade","Recuperação","Evidências","Configurações"]
};
export function viewLabel(locale:Locale,view:View):string {return labels[locale][views.indexOf(view)]!;}
const dedicated: Partial<Record<OperationAction,View>> = {
 engineCapabilities:"environments",runtimePreflight:"environments",sourceCapture:"environments",relationalSource:"environments",sqliteCatalog:"environments",
 integrity:"integrity",typedMigration:"integrity",typedReview:"integrity",
 recovery:"recovery",independentPlan:"recovery",independentReview:"recovery",workspaceRecoveryPlan:"recovery",workspaceIndependent:"recovery",workspaceRecoveryReview:"recovery",workspaceIndependentReview:"recovery",workspaceCleanup:"recovery",relationalCleanup:"recovery",
 projectReview:"settings",projectPortfolio:"settings",retentionReview:"settings",policyReview:"settings",enginePolicy:"settings"
};
export function actionView(action:OperationAction):View {
 if(action==="analyze")return "overview";
 const specific=dedicated[action];if(specific)return specific;
 const group=operationGroups.find(g=>g.actions.includes(action))?.label;
 switch(group){
 case "groupMigrations":return "migrations";
 case "groupSchema":return "schema";
 case "groupRehearsal":return "rehearsal";
 case "groupEvidence":case "groupRelease":return "evidence";
 default:throw Error("UNMAPPED_ACTION");
 }
}
export function navigationCopy(locale:Locale){
 return ({
 en:{onboarding:"Configure a project",nav:"Control Center sections",all:"All operations",search:"Filter operations",empty:"No matching operations",cancel:"Cancel operation",cancelling:"Cancellation requested; awaiting safe completion.",project:"Active project",unselected:"Not selected"},
 "es-AR":{onboarding:"Configurar un proyecto",nav:"Secciones del Control Center",all:"Todas las operaciones",search:"Filtrar operaciones",empty:"Sin operaciones coincidentes",cancel:"Cancelar operación",cancelling:"Cancelación solicitada; esperando finalización segura.",project:"Proyecto activo",unselected:"Sin seleccionar"},
 "pt-BR":{onboarding:"Configurar um projeto",nav:"Seções da central de controle",all:"Todas as operações",search:"Filtrar operações",empty:"Nenhuma operação correspondente",cancel:"Cancelar operação",cancelling:"Cancelamento solicitado; aguardando conclusão segura.",project:"Projeto ativo",unselected:"Não selecionado"}
 } as const)[locale];
}
