# Modelo de migraciones, riesgo y evolución de schema

## Fuentes

MigrationSource = projectId, relativePath, sha256, format, ordinal, direction, optional tool ID, provenance. Discovery offline por rutas configuradas y convenciones sugeridas: SQL plano, Flyway, Liquibase SQL, Prisma, TypeORM SQL exportado, Alembic SQL exportado, Go migrate/goose. Convenciones son hipótesis hasta verificar configuración. No ejecutar TypeScript/Python, ORM hooks, changelogs XML/YAML con includes remotos, procedimientos o scripts importados arbitrariamente. Los formatos no interpretados quedan UNSUPPORTED.

Orden: adapter explícito, no sorting lexicográfico universal. Duplicados, gaps, checksum mismatch, múltiples heads y orden incierto se muestran con fuente; gaps pueden ser válidos según herramienta. Ledger de origen opcional, de solo lectura, consulta predefinida; no editar, reparar ni marcar como aplicado. Diferenciar archivo modificado de drift real.

## Modelo de schema

Snapshot v1: engine family/version, namespace scope, source kind (declared/observed), timestamp, objects, completeness, omissions, hash. Tabla/columna/constraint/index incluyen identificadores calificados, tipos, nullability, default expression, references, actions, index order, collation si soportada y procedencia. Vistas, funciones, triggers y extensiones son capability-specific. Preservar case/quoting semánticos; no reducir a lowercase indiscriminadamente. Rename requiere evidencia explícita, no heurística convertida en certeza.

Diff: added/removed/changed/unknown. Comparar mismo dialecto, versión compatible y scope equivalente. Ausencia de permiso no equivale a objeto removido. Graph de dependencias diferencia referencias resueltas, inferidas y faltantes; no construir orden ejecutable si hay ciclo o desconocido crítico.

## Catálogo de reglas iniciales

| Regla     | Detección                                | Evidencia/limitación                                                                                             |
| --------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| DDL-001   | DROP TABLE/COLUMN o TRUNCATE             | Source span; pérdida potencial, no datos perdidos observados                                                     |
| DDL-002   | Cambio de tipo/narrowing                 | Comparación tipos por dialecto; requiere fixture                                                                 |
| DDL-003   | NOT NULL/default sobre columna existente | Riesgo de filas incompatibles, rewrite depende motor                                                             |
| DDL-004   | Cambio FK/unique/check/PK                | Detectar nueva restricción y validar datos explícitos                                                            |
| DDL-005   | Index/rewrite/locking                    | Riesgo estimado por engine/version; no downtime estimado sin datos                                               |
| DML-001   | UPDATE/DELETE amplios                    | Predicate ausente o no analizable; no ejecutar fuera sandbox                                                     |
| DML-002   | Backfill                                 | Identificar pasos y requisitos de completitud                                                                    |
| MIG-001   | Ledger checksum/orden                    | Comparar con manifest explícito; no corregir                                                                     |
| MIG-002   | Dependencia no resuelta                  | Source y scope; bloquea si relevante                                                                             |
| REC-001   | Ausencia de down/restore plan            | No implica que rollback sea posible o imposible; exige estrategia explícita                                      |
| SEC-001   | Operación externa/privilegiada           | Bloquear ejecución: attach externo, filesystem, extension peligrosa, networking, program/shell, cambio de rol/DB |
| DRIFT-001 | Diferencia de schema                     | Diff comparable y provenance; desconocido si parcial                                                             |

Severidad: critical/high/medium/low/info + confidence qualitative + ruleVersion. No sumar a un porcentaje de seguridad. Waivers con ID, razón, owner, expiración y hash de regla/alcance; jamás deshabilitan controles de seguridad. Static findings son inferencias; runtime evidence se almacena aparte.

## Parsing y execution boundary

Parser dialect-aware con límites; strings, quoted identifiers, dollar quotes, delimitadores y batch syntax específicos. No usar split(';'). La ejecución usa el mismo statement identity validado; si el parser no puede asegurar clasificación/segmentación, bloquear rehearsal, permitir análisis parcial. No interpolar SQL desde webview; parámetros para catálogo e invariantes; identifiers allowlisted/quoted por adapter. SQL de migración es input no confiable, incluso versionado en Git; el aislamiento sigue siendo obligatorio aunque supere análisis estático.

The typed fixture planner is an independent restricted model, not a general PostgreSQL parser. It produces deterministic group hashes and simulated transitions, with runtime authority always blocked. See [TYPED_MIGRATION_SAFETY](TYPED_MIGRATION_SAFETY.md).

Seven explicit SQL export profiles now use a Persistivo manifest with ordered IDs, local SQL paths, exact SHA-256 and declared dependencies. Native scripts, ORM execution and native checksum equivalence are not supported. See [FRAMEWORK_WORKBENCH](FRAMEWORK_WORKBENCH.md).
