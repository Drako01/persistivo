const catalogs = {
  "en": {
    "title": "Control Center",
    "tagline": "Change the schema. Preserve the data.",
    "offline": "Offline · PostgreSQL",
    "idle": "Select a project and inspect migrations without running SQL.",
    "analyze": "Analyze migrations",
    "blocked": "Trust this workspace before reading migration files.",
    "noFolder": "Open a local workspace folder first.",
    "select": "Select the local project",
    "directory": "Migration directory (direct child)",
    "version": "Declared PostgreSQL version",
    "busy": "Analyzing migrations…",
    "failed": "Analysis blocked. Check the directory, filenames, limits and access.",
    "partial": "Partial lexical evidence — not a release gate.",
    "files": "Migrations",
    "bytes": "Bytes",
    "duplicates": "Duplicate ordinals",
    "gaps": "Ordering gaps",
    "path": "File",
    "hash": "SHA-256",
    "inspection": "Inspection",
    "spans": "Spans",
    "empty": "No migrations found.",
    "unknown": "No catalog or execution available.",
    "retry": "Analyze again",
    "changed": "Workspace changed. Select a project again.",
    "launcher": "Open Control Center",
    "unsupported": "Unsupported",
    "malformed": "Malformed",
    "partialState": "Partial",
    "criticalRisks": "Critical static risks",
    "highRisks": "High static risks",
    "unknownFiles": "Files with unknown syntax"
  },
  "es-AR": {
    "title": "Centro de control",
    "tagline": "Cambiá el esquema. Preservá los datos.",
    "offline": "Sin conexión · PostgreSQL",
    "idle": "Seleccioná un proyecto e inspeccioná migraciones sin ejecutar SQL.",
    "analyze": "Analizar migraciones",
    "blocked": "Confiá en este espacio de trabajo antes de leer migraciones.",
    "noFolder": "Abrí primero una carpeta de trabajo local.",
    "select": "Seleccioná el proyecto local",
    "directory": "Directorio de migraciones (hijo directo)",
    "version": "Versión declarada de PostgreSQL",
    "busy": "Analizando migraciones…",
    "failed": "Análisis bloqueado. Revisá directorio, nombres, límites y permisos.",
    "partial": "Evidencia léxica parcial; no habilita una versión.",
    "files": "Migraciones",
    "bytes": "Bytes",
    "duplicates": "Ordinales duplicados",
    "gaps": "Discontinuidades de orden",
    "path": "Archivo",
    "hash": "SHA-256",
    "inspection": "Inspección",
    "spans": "Segmentos",
    "empty": "No se encontraron migraciones.",
    "unknown": "Catálogo y ejecución no disponibles.",
    "retry": "Analizar de nuevo",
    "changed": "Cambió el espacio de trabajo. Seleccioná otro proyecto.",
    "launcher": "Abrir centro de control",
    "unsupported": "No soportado",
    "malformed": "Malformado",
    "partialState": "Parcial",
    "criticalRisks": "Riesgos estáticos críticos",
    "highRisks": "Riesgos estáticos altos",
    "unknownFiles": "Archivos con sintaxis desconocida"
  },
  "pt-BR": {
    "title": "Central de controle",
    "tagline": "Altere o esquema. Preserve os dados.",
    "offline": "Offline · PostgreSQL",
    "idle": "Selecione um projeto e inspecione migrações sem executar SQL.",
    "analyze": "Analisar migrações",
    "blocked": "Confie neste espaço de trabalho antes de ler migrações.",
    "noFolder": "Abra primeiro uma pasta de trabalho local.",
    "select": "Selecione o projeto local",
    "directory": "Diretório de migrações (filho direto)",
    "version": "Versão declarada do PostgreSQL",
    "busy": "Analisando migrações…",
    "failed": "Análise bloqueada. Verifique diretório, nomes, limites e permissões.",
    "partial": "Evidência léxica parcial; não autoriza uma versão.",
    "files": "Migrações",
    "bytes": "Bytes",
    "duplicates": "Ordinais duplicados",
    "gaps": "Lacunas na ordem",
    "path": "Arquivo",
    "hash": "SHA-256",
    "inspection": "Inspeção",
    "spans": "Segmentos",
    "empty": "Nenhuma migração encontrada.",
    "unknown": "Catálogo e execução indisponíveis.",
    "retry": "Analisar novamente",
    "changed": "O espaço de trabalho mudou. Selecione um projeto novamente.",
    "launcher": "Abrir central de controle",
    "unsupported": "Não suportado",
    "malformed": "Malformado",
    "partialState": "Parcial",
    "criticalRisks": "Riscos estáticos críticos",
    "highRisks": "Riscos estáticos altos",
    "unknownFiles": "Arquivos com sintaxe desconhecida"
  }
} as const;

export type Locale = keyof typeof catalogs;
export type MessageKey = keyof typeof catalogs.en;

export function resolveLocale(configured: string, editorLanguage: string): Locale {
  const value = (configured === "auto" ? editorLanguage : configured).toLowerCase();
  if (value === "es" || value.startsWith("es-")) return "es-AR";
  if (value === "pt" || value.startsWith("pt-")) return "pt-BR";
  return "en";
}

export function messages(locale: Locale): Record<MessageKey, string> {
  return catalogs[locale];
}
