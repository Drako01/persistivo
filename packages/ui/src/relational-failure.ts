import type { Locale } from "./i18n.js";
import type { RelationalFailure } from "../../core/src/relational-failure.js";
const copy: Record<Locale, Record<RelationalFailure, string>> = {
  en: {
    UNSUPPORTED: "This engine, version or host capability is unsupported.",
    STALE: "The approved input changed. Inspect and approve a new plan.",
    APPROVAL_DENIED:
      "Approval was not granted. No new execution is authorized.",
    INTERRUPTED:
      "Execution was interrupted or expired. Review the journal; do not replay.",
    IDENTITY:
      "Target, image, file identity or isolation could not be verified. Keep unknown resources untouched.",
    TLS: "TLS identity or certificate verification failed.",
    AUTH: "The metadata-only credentials were rejected.",
    PRIVILEGES: "The effective role privileges are not permitted.",
    CONNECTION: "The engine connection could not be established or was lost.",
    CLIENT: "The trusted client or exact engine profile is incompatible.",
    INTEGRITY:
      "A statement or integrity check failed. Inspect observed effects.",
    JOURNAL: "Evidence or journal binding failed verification.",
    UNCERTAIN: "The outcome is uncertain. Automatic replay is blocked.",
    BLOCKED:
      "Operation blocked. Verify the configuration, permissions and capability matrix.",
  },
  "es-AR": {
    UNSUPPORTED:
      "El motor, la versión o la capacidad del host no está soportada.",
    STALE: "Cambió la entrada aprobada. Revisá y aprobá un nuevo plan.",
    APPROVAL_DENIED:
      "No se concedió la aprobación. No se autoriza una nueva ejecución.",
    INTERRUPTED:
      "La ejecución se interrumpió o expiró. Revisá el journal; no la repitas automáticamente.",
    IDENTITY:
      "No se pudo verificar la identidad o el aislamiento del target, imagen o archivo. No elimines recursos desconocidos.",
    TLS: "Falló la verificación de identidad TLS o del certificado.",
    AUTH: "Se rechazaron las credenciales de solo metadatos.",
    PRIVILEGES: "Los privilegios efectivos del rol no están permitidos.",
    CONNECTION: "No se pudo establecer la conexión con el motor o se perdió.",
    CLIENT:
      "El cliente confiable o el perfil exacto del motor es incompatible.",
    INTEGRITY:
      "Falló una sentencia o una verificación de integridad. Revisá los efectos observados.",
    JOURNAL: "Falló la verificación del vínculo de evidencia o journal.",
    UNCERTAIN:
      "El resultado es incierto. La reejecución automática está bloqueada.",
    BLOCKED:
      "Operación bloqueada. Verificá configuración, permisos y matriz de capacidades.",
  },
  "pt-BR": {
    UNSUPPORTED: "O motor, a versão ou a capacidade do host não é suportada.",
    STALE: "A entrada aprovada mudou. Revise e autorize um novo plano.",
    APPROVAL_DENIED:
      "A aprovação não foi concedida. Nenhuma nova execução está autorizada.",
    INTERRUPTED:
      "A execução foi interrompida ou expirou. Revise o journal; não repita automaticamente.",
    IDENTITY:
      "Não foi possível verificar a identidade ou o isolamento do alvo, imagem ou arquivo. Não remova recursos desconhecidos.",
    TLS: "A verificação de identidade TLS ou do certificado falhou.",
    AUTH: "As credenciais somente de metadados foram rejeitadas.",
    PRIVILEGES: "Os privilégios efetivos da função não são permitidos.",
    CONNECTION: "A conexão com o motor não foi estabelecida ou foi perdida.",
    CLIENT: "O cliente confiável ou o perfil exato do motor é incompatível.",
    INTEGRITY:
      "Uma instrução ou verificação de integridade falhou. Revise os efeitos observados.",
    JOURNAL: "A verificação do vínculo de evidência ou journal falhou.",
    UNCERTAIN: "O resultado é incerto. A repetição automática está bloqueada.",
    BLOCKED:
      "Operação bloqueada. Verifique configuração, permissões e matriz de capacidades.",
  },
};
export function relationalFailureMessage(
  locale: Locale,
  reason: RelationalFailure,
) {
  return copy[locale][reason] ?? copy[locale].BLOCKED;
}
