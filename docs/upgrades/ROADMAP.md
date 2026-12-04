# Persistivo — Roadmap maestro de desarrollo y cierre productivo

**Actualización M5 (2026-12-04):** candidato 0.5.0 con Windows y WSL PASS sobre `8c191ba478ace5c97c0d8196cfb321a83068c40b`; M5.G local PASS para el alcance soportado. [Evidencia del owner](../CONTINUITY_STATE.md) y [trazabilidad](../M5_EVIDENCE_QUALITY.md). Quality exact-head y publicación pendientes. Se preservan los criterios RF individuales para reconciliación detallada; M6 no iniciado en esta rama.

**Actualización M4:** candidato 0.4.0 con calificación local acumulativa PASS en `feat/m4-integrity-rollback-040`. [Evidencia](../CONTINUITY_STATE.md) y [alcance y límites](../M4_INTEGRITY_RECOVERY.md). CI y publicación pendientes; criterios originales conservados.

**Revisión:** 2026-12-03 | **Repositorio:** https://github.com/Drako01/persistivo | **Owner:** ArmoTuSitio
**Archivos complementarios:** [CHECKLIST.md](CHECKLIST.md) y [PROMPT_MAESTRO.md](PROMPT_MAESTRO.md).

## 0. Mandato, estado real y criterio de alcance

Este plan es acumulativo: conserva M0–M9 y RF-01–46 del alcance original, RNF-01–12, y agrega criterios ejecutables de producto, release y seguridad. Los hitos son familias de alcance, no obligación de reinstalar versiones históricas. No reiniciar el proyecto, degradar la versión ni duplicar capacidades. La primera tarea de cada sesión es contrastar este plan con código, pruebas, documentación, PRs y CI del HEAD vigente. Cerrar pendientes reales mediante implementación, no otra auditoría independiente.

**Baseline verificado el 03/12/2026:** main fe6bfe6b820147ef972f71a323d69c029c13d005; PR #33 fusionado (https://github.com/Drako01/persistivo/pull/33); manifest 0.1.1, VS Code ^1.147.0, Node >=22.16.0, pnpm 10.11.0. Quality https://github.com/Drako01/persistivo/actions/runs/46978554397: offline-core Ubuntu, Windows y macOS e Installed VSIX E2E SUCCESS. Publish https://github.com/Drako01/persistivo/actions/runs/46978554332: authorize, artifact, github-release, marketplace y open-vsx SUCCESS. GitHub Release v0.1.1 publicada con VSIX, SHA256SUMS, SBOM, qualification, inspection y build inventory: https://github.com/Drako01/persistivo/releases/tag/v0.1.1. Los checks de publicación no sustituyen una comprobación independiente de descarga y renderizado de cada registry.

La documentación de PR #29 y #30 describe los cuatro motores, runtimes tipados, catálogo, journal, backup/restore, CLI y nueve secciones del Control Center. Existen pruebas reales históricas de PostgreSQL 16.16, MySQL 8.4.4, MariaDB 11.4.5 y SQLite nativo, y validación Windows de VS Code 1.147.0/1.149.0. No extrapolar a versiones, plataformas, SQL arbitrario, motores o flujos no probados. La evidencia histórica de UI/operador no se convierte automáticamente en aceptación del VSIX vigente. Resolver las notas obsoletas de documentación sin borrar el historial. **No se declara PRODUCTION_GO=YES** por el solo hecho de publicar 0.1.1.

### Secuencia y política de entrega

| Hito | Versión objetivo histórica | Alcance                                     | Dependencia |
| ---- | -------------------------- | ------------------------------------------- | ----------- |
| M0   | Foundation                 | Identidad, contratos, documentación         | Ninguna     |
| M1   | 0.1.0-dev                  | Core, PostgreSQL, parser, Control Center    | M0          |
| M2   | 0.2.0-dev                  | Riesgos, drift, ledger y dependencias       | M1          |
| M3   | 0.3.0-dev                  | Ensayo aislado                              | M2          |
| M4   | 0.4.0-dev                  | Integridad, rollback, restore               | M3          |
| M5   | 0.5.0-dev                  | Evidencia, comparación y gates              | M4          |
| M6   | 0.7.0-beta                 | CLI, CI, interoperabilidad y cuatro motores | M5          |
| M7   | 0.9.0-rc                   | Hardening, UX y calificación                | M1–M6       |
| M8   | 1.0.0                      | Release relacional estable                  | M0–M7       |
| M9   | 1.x                        | SQL Server y MongoDB                        | M8          |

Cada ítem numerado es verificable; el checklist contiene exactamente los mismos IDs. Para cada paquete acordar internamente su alcance a partir de pendientes relacionados, implementar código, UI/CLI, pruebas y docs integrados, ejecutar gates y abrir un solo PR completo. Priorizar paquetes amplios con cohesión funcional; no inflar commits/archivos ni fraccionar funcionalidades para aparentar avance. No abrir PR de paquete incompleto. Diferenciar implementación completa, calificación CI y aceptación humana. Las ampliaciones fuera del alcance estable requieren ADR y no deben bloquear una versión si están explícitamente fuera de su contrato.

## M0 — Foundation y gobierno

- **M0.01** Validar licencia MIT, publisher armotusitio, manifest, metadatos, enlaces de repositorio y nombres; conservar identidad aprobada y versionar ADR de cambios.
- **M0.02** Consolidar AGENTS, PRODUCT_SCOPE, ARCHITECTURE, ENGINE_SUPPORT, MIGRATION_MODEL, REHEARSAL_RECOVERY, DATA_INTEGRITY, SECURITY_PRIVACY, EVIDENCE, UX_UI, TEST_STRATEGY, CLI_CI_RELEASE, ECOSYSTEM, ROADMAP, ACCEPTANCE_CHECKLIST y CONTINUITY_STATE; no sustituir evidencia histórica.
- **M0.03** Verificar branding original: logo, iconos PNG 128/256/512, Activity Bar SVG monocromo, variantes, tokens, moodboard, fuentes y capturas reales; prohibido estilo retro o rediseño no autorizado. README EN/ES/PT-BR honesto y consistente con capacidades.
- **M0.04** Establecer mapa código↔RF/RNF↔tests↔UI/CLI↔evidencia; reconciliar HEAD/PR/CI/release y anotar pendientes, bloqueantes y decisiones. Validar links internos y ausencia de credenciales.
- **M0.G** Salida: documentación versionada, decisiones explícitas, backlog trazable y marca preservada; sin recrear repositorio ni código existente.

## M1 — Core, PostgreSQL, parser y Control Center

### RF-01 — Workspace y multiproyecto

- **RF-01.1** Detectar roots/subproyectos y configuraciones declaradas; selector explícito, estado y storage por ProjectId, rutas canónicas Windows/POSIX, límites de descubrimiento.
- **RF-01.2** Invalidar resultados, planes y consentimientos al cambiar root/config/engine/archivos; rechazar mensajes stale por projectId/runId y preservar contexto al navegar.
- **RF-01.3** Probar multi-root, monorepo, cambios concurrentes, symlinks, roots virtuales/no confiables, aislamiento de historial y errores recuperables.

### RF-02 — Descubrimiento y orden de migraciones

- **RF-02.1** Configurar directorios/manifest explícitos, orden por adapter, up/down separados; registrar SHA-256 de bytes reales, archivo relativo, ordinal, tamaño y procedencia.
- **RF-02.2** Detectar duplicados, gaps según framework, nombres ambiguos, archivos faltantes, cambios entre revisión y ejecución; leer con límites y protección de identidad/rutas.
- **RF-02.3** Probar orden numérico, LF/CRLF exacto, codificación inválida, exceso de archivos/bytes, TOCTOU y fuente modificada; navegar a ubicación exacta desde UI.

### RF-03 — Engine registry y capacidades

- **RF-03.1** Mantener registry tipado por familia/version/capability, contrato de adapters y perfiles explícitos; separar declarado, observado y no soportado.
- **RF-03.2** Detectar versión real solo mediante probe aprobado; bloquear mismatch de engine/version/config/driver y fallar cerrado ante operaciones no calificadas.
- **RF-03.3** Probar dispatch independiente y matriz de capacidades; mantener compatibilidad con PostgreSQL existente al agregar adapters.

### RF-04 — Inspección SQL

- **RF-04.1** Lexer/parser acotado por dialecto, source spans, comentarios, strings, quoted identifiers, dollar quotes, delimitadores y batch boundaries; nunca split(';').
- **RF-04.2** AST/modelo tipado para DDL/DML admitido; separar análisis parcial de compilación ejecutable. Clasificar funciones/SQL dinámico, privilege, filesystem y networking como bloqueados si no son demostrablemente seguros.
- **RF-04.3** Probar inputs malformados/hostiles, escapes, múltiples statements, Unicode y profundidad/size; ningún SQL ambiguo obtiene permiso de ejecución.

### RF-05 — Schema snapshots y catálogo PostgreSQL

- **RF-05.1** Modelo versionado con schema/table/column/type/default/nullability, constraints, indexes y FK; identifiers calificados, scope, fuente, completeness y digest.
- **RF-05.2** Captura local/import y catálogo PostgreSQL metadata-only mediante consultas allowlisted, least privilege, aprobación DNS/TLS y versión exacta; no filas de negocio.
- **RF-05.3** Normalizar sin perder semántica de quoting/case/tipo/orden; omitir/redactar metadata sensible. Probar catálogo real, permisos parciales y snapshots corruptos.

### RF-06 — Control Center y UX central

- **RF-06.1** Un clic sobre icono Activity Bar abre/revela el WebviewPanel en área central; jamás dashboard Side Bar/Secondary Side Bar ni segundo clic. Singleton, command alternativa, dispose/reopen, conservar selección y foco.
- **RF-06.2** Completar nueve vistas: Overview, Migrations, Schema, Environments, Rehearsal, Integrity, Recovery, Evidence y Settings. Cada vista con estado vacío/cargando/error/partial/stale/blocked/cancelled/success, acción primaria contextual y navegación a código.
- **RF-06.3** Mantener branding forest/mint/amber y referencia directa de Vivativo; layout responsive, jerarquía, acciones claras, tablas/grafos accesibles, filtros, búsqueda y feedback real. No rediseñar identidad ni usar mockups retro.
- **RF-06.4** Host bridge con schemas, allowlist, CSP nonce y validación de workspace trust; no secretos en webview, no comandos/red automáticos, evitar focus theft en dialogs.
- **RF-06.5** E2E real: clic físico, tab central, singleton, cambio de proyecto, cierre/reapertura, teclado, export, aprobación y cancelación; capturas reales con datos sintéticos, comparación visual y revisión humana con Vivativo.
- **M1.G** Salida: análisis offline y catálogo seguro, navegación central real, core sin IO y pruebas positivas/negativas de RF-01–06.

## M2 — Riesgos, schema drift y dependencias

### RF-07 — DDL destructivo

- **RF-07.1** Clasificar DROP TABLE/COLUMN, TRUNCATE, alteraciones destructivas y efectos dependientes del dialecto; source span, ruleVersion, severidad, alcance y rationale.
- **RF-07.2** Diferenciar riesgo potencial, efecto observado y desconocido; incluir alternativas manuales seguras y fixtures de false positives (comentarios/strings/identifiers).

### RF-08 — Tipos, defaults y nullability

- **RF-08.1** Detectar narrowing, precision/scale, conversiones, NOT NULL, defaults y cambios de collation según dialecto/version; no deducir rewrite sin evidencia.
- **RF-08.2** Generar precondiciones explícitas de validación/backfill; probar límites numéricos, valores nulos, truncamiento y conversions con fixtures por motor.

### RF-09 — Constraints

- **RF-09.1** Detectar cambios PK/FK/unique/check, acciones ON DELETE/UPDATE, validación diferida, índices y constraints compuestos; representar dependencias.
- **RF-09.2** Probar duplicados, huérfanos, null semantics y restricciones nuevas con control positivo/negativo; unsupported no equivale a validado.

### RF-10 — Índices y bloqueo

- **RF-10.1** Reglas versionadas sobre creación/remoción/rebuild, concurrent index, online DDL, lock/rewrite e implicit commits; explicar límites por engine/version.
- **RF-10.2** Requerir observación acotada en sandbox para afirmar tiempo/bloqueo; no estimar downtime productivo. Probar casos de índice inválido y partial commit.

### RF-11 — DML y data migrations

- **RF-11.1** Detectar UPDATE/DELETE amplio, predicate incierto, backfill masivo, transformaciones irreversibles y orden incorrecto; no ejecutar en análisis.
- **RF-11.2** Proponer preconditions e invariantes explícitas; probar where, joins/CTE no soportadas, nulls y operaciones ambiguas sin falsos PASS.

### RF-12 — Schema drift

- **RF-12.1** Diff determinista added/removed/changed/unknown entre snapshots comparables; validar engine, scope, completeness y fingerprint.
- **RF-12.2** Comparar objeto/campo, tipo/default/constraint/index/orden/foreign key; rename solo con evidencia explícita. No tratar falta de permiso como eliminación.
- **RF-12.3** UI con filtros, severidad, navegación a origen y export; fixtures de drift real, metadata parcial y snapshots no comparables.

### RF-13 — Migration ledger

- **RF-13.1** Importar ledger o metadata read-only con semántica nativa de framework; reconciliar version, ordinal, checksum disponible, status/dirty y múltiples heads.
- **RF-13.2** Detectar pendientes, duplicados, reordered, checksum changed y gaps reales; no inventar checksum faltante ni editar ledger. Probar ledger parcial/corrupto y diferencias de herramientas.

### RF-14 — Dependencias y orden

- **RF-14.1** Construir grafo de FK, objetos y dependencias de migraciones con origen/resolución; detectar cycles, referencias no resueltas y alcance desconocido.
- **RF-14.2** Orden topológico solo cuando evidencia permite; bloqueo ante ciclo relevante. Vista grafo y alternativa tabular/teclado, source navigation y tests deterministas.

### RF-15 — Risk policy y excepciones

- **RF-15.1** Registry versionado de rules/severity, rationale, confidence cualitativa y policy; waivers explícitos con owner, reason, expiry, rule/scope/hash.
- **RF-15.2** Nunca permitir waiver de seguridad/ownership; invalidar excepciones stale. Gate strict y regression-only trazable, tests de expiración y manipulación.
- **M2.G** Salida: riesgo, ledger, diff y dependencia reproducibles; no ejecutar SQL, no confundir inferencia estática con prueba runtime.

## M3 — Ensayo de migraciones aisladas

M3 en desarrollo en `feat/m3-isolated-rehearsal-030`, checkpoint de código `37da7d1d1497ff6bbbc44d20ecb172a822298268`: mejoras de approvals, provisioning, journal v2, fixtures sintéticas, CLI, clasificación de fallos, snapshots y drift con evidencia enlazada. Alcance y pendientes en [M3_ISOLATED_REHEARSAL.md](../M3_ISOLATED_REHEARSAL.md). Tests NOT_RUN para este SHA; no se cierran RF ni gates, no hay candidato 0.3.0 completo ni PR.

### RF-16 — Entornos y autoridad

- **RF-16.1** Tipos separados SourceReadOnly y OwnedDisposable; offline default, fuente metadata-only opcional; ningún path de escritura a origen, producción o compartido.
- **RF-16.2** Perfiles por proyecto/engine, aliases SecretStorage, aprobación separada DNS/conexión y TLS; sin auto-red, no SQL arbitrario en fuente.
- **RF-16.3** Probar credenciales sin permiso de write, identidad equivocada, fuente caída, ACL parcial y rechazo de target/source interchange.

### RF-17 — Provisioning y ownership

- **RF-17.1** PostgreSQL/MySQL/MariaDB: trusted local Docker, imagen/version/digest exactos, no descarga implícita, IDs/nonce/labels/receipt privado; SQLite: archivo nuevo propio y realpath/file identity.
- **RF-17.2** Aislamiento sin host mounts, docker socket, privileged, host networking o egress no verificado; rol mínimo, límites CPU/RAM/disk/tiempo según capacidad real.
- **RF-17.3** Rechazar contexto remoto, imagen desconocida, permisos excesivos y recursos preexistentes; comprobar ownership antes de ejecutar y cleanup. Tests de colisión y target reemplazado.

### RF-18 — Plan y aprobación

- **RF-18.1** Plan canónico con proyecto, hashes, orden, statements tipados, engine, image digest, fixture/seed, límites, riesgos, cleanup y recovery; digest y expiry.
- **RF-18.2** Dos etapas: aprobar provisioning, verificar target concreto y aprobar ejecución ligada a su identidad. Mostrar plan exacto y cambios; rechazo o stale no ejecutan.
- **RF-18.3** Probar edición de SQL/config/target/policy, doble clic, expiración, cancelación y manipulación de plan; CLI no interactiva exige política explícita equivalente.

### RF-19 — Fixtures sintéticas

- **RF-19.1** Dataset determinista con seed/clock/hash, tenants, órdenes, pagos, FKs, nulls, precisión, duplicados y límites; baseline good y variantes negativas.
- **RF-19.2** Generar únicamente dentro del target verificado, registrar exclusiones y precondiciones, presupuesto de filas/bytes. No copiar dumps/PII; comprobar repetibilidad.

### RF-20 — Migration runner

- **RF-20.1** Compilar solo subset tipado permitido, revalidar bytes/identidad/role antes de statements; ejecutar orden exacto y journal de intent/result por statement.
- **RF-20.2** Respetar transaction groups, savepoints, expected SQLSTATE, DDL no transaccional/concurrent index e implicit commit; detener ante error inesperado o estado incierto.
- **RF-20.3** Timeout, cancelación, bounded stdout/stderr, no shell/auto retry/replay. Distinguir error SQL, transporte, disconnect y unknown; pruebas reales de atomicidad y partial commit.

### RF-21 — Snapshots antes/después

- **RF-21.1** Capturar schema e invariantes baseline, checkpoints y post; hashes, scope, adapter version, completeness y evidencia por fase.
- **RF-21.2** Reconciliar efectos esperados/observados, detectar no comparabilidad, registrar resultado parcial sin PASS. Probar estado alterado y snapshot fallido.

### RF-22 — Cancelación y limpieza

- **RF-22.1** Cancel propio por AbortSignal/timeout con exclusión de reentrada, conservar journal e identificar operación incierta; no matar procesos ajenos.
- **RF-22.2** Cleanup con identidad/ownership revalidado, solo recursos propios autorizados, no prune ni borrar por nombre; reportar residuos y acción segura.
- **RF-22.3** Pruebas cancel during provisioning, SQL y cleanup; disco lleno, fallo de Docker, proceso terminado y target reemplazado. UI mantiene cancel y estado real visible.

### RF-23 — Recovery durable

- **RF-23.1** Journal durable, chain/digests, intent antes del efecto y receipt host privado; distinguir interruption, cleanup pending, unknown y completed.
- **RF-23.2** Detectar run stale, comprobar proceso original muerto e identidad exacta, nuevo consentimiento para cleanup. Nunca ejecutar SQL de nuevo ni usar journal importado como autoridad.
- **RF-23.3** Probar abrupt exit y tampering por plataforma; Windows interrupted cleanup se mantiene bloqueado mientras no exista prueba segura equivalente.
- **M3.G** Salida: rehearsal real del subset calificado, approvals e isolation, journal y cleanup verificables; sin escritura a fuente incluso ante fallos.

## M4 — Integridad, rollback y recuperación

### RF-24 — Invariant DSL

- **RF-24.1** Schema versionado y tipado para rowCount, nullCount, uniqueness compuesta, FK violations, ranges, constraints, aggregate sum/min/max y requiredObject; NULL y decimal explícitos.
- **RF-24.2** Generar consultas allowlisted parametrizadas con identifiers validados; no eval, arbitrary SELECT o funciones del usuario; límites de datos y consultas.
- **RF-24.3** UI/CLI config, preview y resultados por ID; probar operador no soportado, datos truncados, absent vs null, coerción y comparación exacta.

### RF-25 — Preservación de datos

- **RF-25.1** Comparar keys sintéticas, conteos, valores seleccionados y hashes canónicos con orden/tipo/collation definidos; registrar scope y exclusiones.
- **RF-25.2** Detectar pérdida, duplicación y alteración aunque conteos coincidan; no inferir integridad global. Tests con filas distintas de igual cantidad y precisión decimal.

### RF-26 — Backfill

- **RF-26.1** Declarar preconditions, expectativa por fase y checks remaining nulls, duplicates, ranges y aggregate reconciliation; observar antes y después.
- **RF-26.2** Probar backfill incompleto, concurrent/partial failure y segundo pase idempotente cuando declarado; no asumir backfill por código exit 0.

### RF-27 — Rollback

- **RF-27.1** Distinguir rollback transaccional de down migration; down explícitamente authored y hash-bound, solo sandbox verificado con plan aprobado.
- **RF-27.2** Comparar schema y data con baseline, tratar implicit commit/DDL parcial y pérdida irreversible; no generar rollback automático.
- **RF-27.3** Pruebas reales successful rollback, expected rejection, down incorrecto, falta de datos, cancelación y unknown sin replay.

### RF-28 — Backup / restore independiente

- **RF-28.1** Crear backup únicamente de fixture propia, bounded bytes/timeout, digest, metadata y formato native por motor; nunca fuente real.
- **RF-28.2** Restaurar a segundo target recién creado y verificado con autorización independiente; comprobar schema, data, constraints, invariantes y hashes comparables.
- **RF-28.3** Probar backup corrupto, restore incompleto, target mismatch, cleanup de ambos y storage exhaustion. No afirmar RPO/RTO productivos.

### RF-29 — Forward recovery

- **RF-29.1** Selección explícita de compensating migration, source hashes, nuevas preconditions, target/plan y journal independiente.
- **RF-29.2** Verificar estado resultante e invariantes; recovery fallida permanece FAIL/INCONCLUSIVE. Probar efecto parcial y rechazo de compensación inventada.

### RF-30 — Expand/contract

- **RF-30.1** Modelar expand, coexistencia, backfill, compatibilidad antigua/nueva y contract con gates explícitos y ventana declarada.
- **RF-30.2** Fixtures de consumidores antiguos/nuevos y evidencia Contractivo opt-in; bloquear contract si faltan checks obligatorios. No inferir compatibilidad de producción.

### RF-31 — Failure injection

- **RF-31.1** Fixture own-only con errores SQL, constraints, disconnect, cancel, partial DDL, timeout y crash; deterministic failure checkpoints.
- **RF-31.2** Registrar efectos durables, journal, recuperación posible e incertidumbre; testear no replay automático y cleanup exacto.

### RF-32 — Lock observations

- **RF-32.1** Medir lock/wait/timeout/timing de fixture con conexiones propias acotadas, UTC/monotonic clock y versión/entorno.
- **RF-32.2** Probar contención real por engine y cancelación; diferenciar observación de estimación estática, no extrapolar SLA ni downtime.
- **M4.G** Salida: invariantes y recuperación comprobadas en fixtures reales, escenarios negativos y estados parciales sin ocultar.

## M5 — Evidencia, regresiones y quality gates

### RF-33 — Reporte versionado

- **RF-33.1** JSON canónico con schemaVersion, run/project IDs, engine/version, config/source/fixture/plan hashes, target kind, timestamps, findings, observations, verdicts, recovery y cleanup.
- **RF-33.2** Separar STATIC_RISK, OBSERVED y assertion verdict; reconciliar totals/completeness/omissions. Export Markdown/JUnit con escaping y sin falsos PASS.
- **RF-33.3** Golden reports, version migration y validación de import; distinguir evidencia local no autenticada y calificación de release firmada.

### RF-34 — Baseline y regresiones

- **RF-34.1** Baseline explícito con digest; match por check/object/source y semántica, engine/fixture/seed/scope/adapter/policy comparables.
- **RF-34.2** Clasificar introduced, existing, resolved, stable, new finding, changed-expectation y unknown; no atribuir causalidad a commit.
- **RF-34.3** UI compare con motivos, filtros y source links; tests de no comparabilidad, fail preexistente, changed scope y run incompleto.

### RF-35 — Historial y persistencia

- **RF-35.1** Storage por proyecto y schemaVersion, atomicidad donde soportada, límites por bytes/retención, validación y recuperación no destructiva de corrupción.
- **RF-35.2** Búsqueda, filtros y drilldown de run/journal; import no confiable, archive removal exact-hash-bound y consentimiento. No borrar evidence crítica ni recursos físicos por retención.
- **RF-35.3** Probar crash write, symlink, race, tampering, retention y permisos; preservar original y reportar partial history.

### RF-36 — Release readiness

- **RF-36.1** Política versionada de strict/regression-only; PASS, FAIL, INCONCLUSIVE, BLOCKED, SKIP, CANCELLED, UNSUPPORTED separados; estado de ejecución independiente.
- **RF-36.2** Gate fail-closed para evidencia obligatoria ausente, limpieza pendiente, baseline incompatible o scope parcial; razones y exit codes estables.
- **RF-36.3** Separar gate de ensayo local y release dossier con exact artifact/provenance/owner acceptance; no certificar producción con reportes sintéticos/importados.

### RF-37 — Redacción y export

- **RF-37.1** SecretStorage/env efímero, redacción de DSN, SQL literals, schema/default sensibles, paths y errores; omitir si no se puede sanear, sin filas crudas.
- **RF-37.2** Preview y confirmación de destino, atomic export, schema validation y límites; JSON/MD/JUnit con escaping y razón de omisiones.
- **RF-37.3** Canary secrets en UI, clipboard, logs, stdout/stderr, reportes, history y artifacts; prueba de cancelación de export preserva revisión.

### RF-38 — Change review

- **RF-38.1** Resumen accionable por file/line/digest, regla, severidad, riesgo estático, observación, sugerencia y limitaciones; navegación al editor.
- **RF-38.2** Comparar revisión con baseline, stale detection y export profesional; no editar SQL automáticamente ni publicar sin aprobación.
- **M5.G** Salida: cada veredicto y gate tiene evidencia verificable, datos sensibles protegidos y comparabilidad honesta.

## M6 — CLI, CI/CD, interoperabilidad y motores adicionales

### RF-39 — CLI parity

- **RF-39.1** Inventariar comandos reales del CLI y mapear validate/analyze/plan/rehearse/compare/report/gate a use cases compartidos; mantener nombres y compatibilidad existentes.
- **RF-39.2** Validar args/config, stdout machine-readable/stderr diagnóstico, exit codes y cancelación; no secreto en argv, network/owned sandbox opt-in separado.
- **RF-39.3** Paridad UI/CLI sobre fixture y reports golden; probar help, invalid input, denied approval, unsupported y output parcial.

### RF-40 — CI integration

- **RF-40.1** Ejemplos offline y sandbox opt-in para GitHub Actions; presupuesto, artifacts redacted, policy gates y least privilege; ningún secreto productivo.
- **RF-40.2** Mantener Quality de Ubuntu/Windows/macOS e Installed VSIX E2E; inspeccionar nombres exactos del ruleset antes de merge. Reutilizar artifacts, cache y ejecutar pruebas locales primero.
- **RF-40.3** Pruebas reales por motor en runners elegibles, salida fail-closed, workflow pinned SHA y recovery sin reintentar mutaciones. No neutralizar checks para ahorrar minutos.

### RF-41 — Framework adapters

- **RF-41.1** Flyway y Liquibase: discovery explícito, orden/repeatables y ledger metadata; cambiosets XML/YAML solo subset seguro, no includes remotos ni ejecución native implícita.
- **RF-41.2** Prisma, TypeORM, Alembic, golang-migrate y goose: SQL exportado/manifest y native metadata; up/down separados, heads/dirty/IDs y checksums solo si existen.
- **RF-41.3** Fixtures por formato: gaps, duplicate, version ambiguity, source changes y unsupported scripts. No ejecutar Python, TypeScript, ORM hooks o scripts importados.
- **RF-41.4** UI onboarding por framework, mapeo de archivos/ledger y source spans, CLI parity; documentar alcance real por adapter y casos no soportados.

### RF-42 — Ecosistema

- **RF-42.1** Envelope versionado producer/version/digest/scope/provenance/limitations; imports external-unverified, validar schema y tamper, sin permisos por evidencia.
- **RF-42.2** Integrar opt-in: Noditrivo impacto, Probato PR review, Orquestivo CI, Vinculivo contexto (schema real), Contractivo consumidores, Vivativo entorno; cada adapter con contrato y tests contra consumidor real antes de afirmar integración.
- **RF-42.3** Intercambio por archivos primero, APIs públicas solo si se justifican. Sin dependencia obligatoria, secretos, DB de terceros ni mutaciones en sus repositorios; distinguir producer-only de E2E.

### RF-43 — Localización y onboarding

- **RF-43.1** EN/es-AR/pt-BR completos para comandos, errores, dialogs, settings, nueve vistas, documentación y ayuda; catálogo de keys, placeholders/plural/long strings.
- **RF-43.2** Wizard por engine/proyecto/framework, configuración create-only revisada, manejo de credenciales, demo sintética y setup checks offline; acción siguiente clara.
- **RF-43.3** Validar flujo completo de instalación normal con datos sintéticos, capturas reales EN/ES/PT cuando proceda, enlaces públicos inmutables y troubleshooting; no mockups presentados como real.

### RF-44 — Calificación multi-engine

- **RF-44.1** PostgreSQL 16.16: conservar parser/runtime, metadata TLS, roles, typed DDL/DML, concurrent indexes, transaction groups, journal, backup independiente y recovery.
- **RF-44.2** MySQL 8.4.4: adapter propio InnoDB, SQL mode/collation, TLS metadata y catálogo, DDL implicit commit, DML savepoints, native dump/restore y cleanup exacto.
- **RF-44.3** MariaDB 11.4.5: adapter independiente, metadata y sintaxis propia, InnoDB, native mariadb-dump, rollback/restore y partial DDL; no asumir equivalencia con MySQL.
- **RF-44.4** SQLite: runtime exacto registrado, read-only source, WAL/sidecar policy fail-closed, owned native files, FK/PRAGMA, table rebuild, transactions, checkpoint y native backup; límites reales y cancel entre statements.
- **RF-44.5** Matriz por engine/version/platform/capability con scope, commands, fixture, CI/host evidence y unsupported; Linux trusted Docker para servers, no anunciar Windows Docker ni remote sin calificación independiente.
- **RF-44.6** E2E por cada motor: onboarding, analysis, plan approvals, rehearsal good/regressed, invariants, rollback/forward/restore, failure/cancel/cleanup, reports y CLI; preservar todos los escenarios PostgreSQL anteriores.
- **M6.G** Salida: cuatro motores relacionales con contrato y pruebas independientes, CLI/UI parity, adapters honestos, i18n y onboarding completos.

## M7 — Hardening y requisitos no funcionales

- **RNF-01.1** Probar source read-only y aislamiento end-to-end: ningún SQL mutante a origen; role, identity, network y cleanup fail-closed; test adversarial de resource swap.
- **RNF-02.1** Local-first, no telemetría/red implícita; SecretStorage y redacción de todos los canales, pruebas canary y no PII/dumps.
- **RNF-03.1** TypeScript strict, fronteras core/application/adapters/CLI/extension/UI según arquitectura real; prohibir IO/vscode/DB/shell en dominio, evitar duplicación, verificar dependencias.
- **RNF-04.1** Aplicar límites verificables: por defecto 100 archivos, 5 MiB SQL, 60 s/statement, 300 s/run y un run/proyecto; override explícito acotado, bounded parser/outputs y cancel.
- **RNF-05.1** Verificar 2 CPU/2 GiB RAM/2 GiB disco donde enforceable; documentar límites nativos SQLite y bloquear si política exige recurso no verificable.
- **RNF-06.1** Reproducibilidad: engine/version/image digest, fixture seed/hash, adapter/config/plan/source hashes, orden y UTC; comparar solo scope equivalente.
- **RNF-07.1** Calificar Windows/Linux/macOS por separado; VS Code mínimo y versión estable soportada, exact native runtime; WSL/SSH/Dev Containers solo si pruebas reales justifican soporte.
- **RNF-08.1** Validación Nielsen y objetivo WCAG 2.2 AA: teclado, focus, labels, landmarks, screen reader humano, contraste, 200% zoom, 320px, reduced motion, temas e i18n; evidencia visual real y aprobación comparada con Vivativo.
- **RNF-09.1** Benchmark reproducible: 500 migraciones o 5 MiB en <=5 s en hardware/fixture documentados, separando límites de runtime y análisis; medir tiempo y memoria, comparar baseline sin claims universales.
- **RNF-10.1** Frozen install, format, typecheck, build, tests, cobertura branches core >=80% y sin regresión no justificada, todos los casos críticos ejecutados. No reducir thresholds ni esconder skips/fails.
- **RNF-11.1** Persistencia bounded y atomic, schema migrations, corruption recovery y security races; comprobar no pérdida de originales ni borrado de evidencia crítica.
- **RNF-12.1** Supply chain: lockfile, acciones pinned, imagen digest, least privilege, SBOM, checksums, provenance exacta, artifact reuse y revisión de dependencias.
- **M7.01** Auditar parser/transport/CSP/SecretStorage/FS/Docker: SSRF, IPv4/IPv6, rebinding, TLS, privilege, host paths, symlink/TOCTOU, SQL injection, XSS y replay; convertir fallas en correcciones y tests, no informe aislado.
- **M7.02** Verificar recuperación tras kill/reload, resource exhaustion, race de workspace, cancellation, permisos y corrupción; errores localizados y pasos manuales seguros.
- **M7.03** Ejecutar UI/CLI normal con VSIX exacto en hosts elegibles, pruebas de instalación limpia, update/compatibilidad, desinstalación sin borrar datos ajenos y verificación de inventario antes/después.
- **M7.04** Confirmar documentación, README y screenshots EN/ES/PT: contenido real, links absolutos/públicos donde registry exige, extensión de imagen coincide con magic bytes, bytes remotos iguales, sin GIF retro.
- **M7.05** Resolver gates pendientes de aceptación humana, operador Docker y plataforma; registrar quién/fecha/entorno y pruebas. Si un gate depende del owner, solicitar acción puntual únicamente cuando no se pueda ejecutar legítimamente.
- **M7.G** Salida: candidato exacto calificado por matriz, sin fallas críticas abiertas; cada límite y unsupported visible. No equivaler test interno con certificación externa.

## M8 — Versión 1.0 estable y distribución

- **M8.01** Revisar RF-01–44, RNF-01–12 y gates M0–M7; cerrar cada criterio de alcance estable con evidencia actual o compatible justificada. Por mandato posterior del owner, RF-45/46 se incorporan al alcance obligatorio de 1.0.0.
- **M8.02** Preparar versión SemVer autorizada, changelog EN/ES/PT cuando corresponda, manifest/publisher/engine/icon, instrucciones y release acceptance; no bajar versión ni republicar sin autorización.
- **M8.03** Ejecutar comandos existentes de package/candidate, inspect, installed y release con argumentos/versions del repo; construir VSIX una sola vez, inventario, SHA-256, SBOM, qualification receipt y provenance verificable.
- **M8.04** Verificar PR exact-head y tree integrado, cuatro checks verdes, sin conflictos, ruleset activo, review threads resueltos; AutoMerge solo autorizado y por protección, jamás bypass. No merge de paquete funcional incompleto.
- **M8.05** Merge de nueva versión autorizada a main dispara publicación automática de mismo VSIX en GitHub Releases, Marketplace y Open VSX. Tag/dispatch solo recovery autorizado, no rebuild, overwrite ni downgrade; OIDC/secret config externa verificable.
- **M8.06** Validar tag→commit/tree, seis assets release, firmas/checksums y versión descargable en tres destinos; comprobar README renderizado e instalación de artifact real. Partial publish se registra y repara por destino sin reemplazar bytes.
- **M8.07** Registrar release dossier, PR, checks, registry receipts, limitaciones, rollback/recovery permitido y decisión del owner. Mantener docs/CONTINUITY_STATE actualizado.
- **M8.G** Salida: PRODUCTION_GO=YES únicamente si todos los gates de alcance estable y aceptación son verificables y el owner aprobó. Significa producto apto para su alcance declarado, no garantía de seguridad de bases productivas.

## M9 — Expansión integrada en 1.0.0 (mandato owner 2026-12-04)

### RF-45 — SQL Server

- **RF-45.1** ADR/RFC de alcance, versiones soportadas, licencia de imagen, driver, TLS, metadata catalog y política de sandbox; fixture y capacidades independientes.
- **RF-45.2** Parser T-SQL/batches GO, identifiers, tipos, constraints/indexes, transacciones/DDL, dependencias y ledger; unknown fail-closed, sin ejecución de procedimientos arbitrarios.
- **RF-45.3** Own-only runtime con roles mínimos, identity/approval/journal, fixtures, invariants, rollback/forward/independent backup restore, cancellation/cleanup y evidencia por statement.
- **RF-45.4** Integrar registry, CLI y nueve vistas con onboarding/i18n; matrix real de SQL Server y regresiones de cuatro motores existentes. Publicar solo capacidades verificadas.

### RF-46 — MongoDB

- **RF-46.1** RFC separado para colecciones, validators, indexes, document schema y transformaciones; no simular SQL ni asumir equivalencia relacional.
- **RF-46.2** Captura metadata-only con credencial mínima, normalización de documentos/validators, drift, index/dependency policy y cambios tipados; no ejecutar JavaScript/arbitrary scripts.
- **RF-46.3** Own-only disposable MongoDB con versión/digest, approvals, synthetic documents, invariants, transactions según topology, recovery/backup restore independiente y safe cleanup.
- **RF-46.4** UI/CLI/evidence/i18n y matriz real MongoDB con good/regressed, cancel/partial effects; preservar adapters relacionales, no afirmar ACID global ni recovery no probada.
- **M9.G** Salida: ambos motores completos y calificados independientemente dentro de la única entrega 1.0.0; preservar regresiones de los cuatro motores originales.

## M10 — alcance solicitado, definición pendiente

El owner amplió la entrega acumulativa 1.0.0 a M6–M10, conservando la rama y un único PR. El roadmap anterior no definía M10 ni RF posteriores a RF-46. No se inventan requisitos ni se acredita un hito inexistente. La definición concreta de M10 queda pendiente; esto no suspende la implementación M6–M9. M8.G exige además M9.G y la aceptación del alcance M10 una vez especificado.

## Política de verificación y continuidad

Comandos reales observados en package.json: pnpm install --frozen-lockfile; pnpm format:check; pnpm typecheck; pnpm build; pnpm test; pnpm test:coverage:gate; pnpm test:benchmark. Para host, installed, package y release leer scripts y documentación vigente antes de ejecutar: requieren ejecutables/paths/digests explícitos. No inventar argumentos ni ejecutar contra recursos del usuario. En cada PR conservar evidencia de SHA exacto, plataforma/engine, comando, salida/resumen, enlaces y límites. Actualizar checklist externo y versión repo sin borrar historial ni marcar ítems por aproximación. Si cambia una especificación, ADR y sincronización explícita. Priorizar el cierre funcional/operativo real antes de sumar motores o publicar versiones.

Fuentes de referencia versionadas: https://github.com/Drako01/persistivo/tree/main/docs ; https://github.com/Drako01/vivativo ; docs/MULTI_ENGINE_QUALIFICATION.md, docs/PRODUCTION_VALIDATION.md, docs/RELEASING.md y docs/CONTINUITY_STATE.md. Reconsultar al comenzar cada sesión.

## M2 / 0.2.0 — checkpoint 2026-12-03 UTC

Base: `1af4281700248e355ea7f2fc7a19fc668903273e` (PR #34); branch: `feat/m2-static-intelligence-020`.
RF-14.1/RF-14.2: shared iterative strongly connected component analysis corrects incomplete cycle membership in relational catalogs, with deterministic dependency-first ordering; regression tests for overlapping cycles, self-references and unresolved dependencies.
RF-15.2: direct policy evaluation now refuses ambiguous finding/waiver identities and protects critical, unknown and security findings even if a caller supplies a waivable flag. Regression tests added. No execution authority or release verdict changes.

Implementation checkpoint only, not a complete M2 delivery. New tests and qualification NOT_RUN: local Git checkout failed DNS resolution; pnpm unavailable. Continue reconciling RF-07–15, particularly engine-specific validation preconditions, partial metadata/drift, ledger semantics, UI/CLI and exact-head tests. No PR, no AutoMerge, no release; manifest remains 0.1.1. External F: plans unavailable; repository copies used. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

### M2 — segundo checkpoint de implementación (2026-12-03 UTC)

Código acumulado después de `710470accf2075d4ca32191192179464bc74180a`, en la misma rama. RF-07.1/RF-11.1: el análisis relacional no considera WHERE anidado un filtro de filas del target; ALTER compuesto ambiguo queda unsupported; backfill solo se reconoce con predicado simple explícito. DML-001 identifica DELETE sin filtro como crítico no eximible y UPDATE filtrado conserva riesgo de selectividad. RuleVersion 1.2.0: las reglas/waivers previos no se reinterpretan como vigentes; evidencia histórica permanece en su formato anterior (no se borra). El manifest sigue 0.1.1.
RF-12.1/12.2/12.3: comparación PostgreSQL verifica cobertura y omisiones equivalentes; la proyección UI/CLI preserva certeza/dirección, no presenta ausencia parcial como eliminación confirmada.
RF-13.2: detectar ordinal duplicado en ledger aplicado, gaps explícitos en review y revalidación de bytes del ledger antes de retornar.
RF-14.1/14.2: referencias a objetos eliminados no apuntan a definiciones pasadas; varias definiciones activas o futuras quedan ambiguas; ordinal cero válido en el modelo de discovery.
Regresiones incorporadas; pruebas exactas, formato, matriz y gates NOT_RUN por entorno sin DNS/pnpm. M2 sigue pendiente; no PR ni release. No se modifica la autoridad de ejecución.

## M2 / 0.2.0 — checkpoint acumulativo 2026-12-03 UTC

Rama: `feat/m2-static-intelligence-020`; base: `1af4281700248e355ea7f2fc7a19fc668903273e`; SHA de código: `f1fdbd1068afe41f7a1007eaba7370f0581f68b8`. No PR abierto.

- RF-07/08/09/10/11: guía de revisión estática/precondiciones por regla, localizada EN/es-AR/pt-BR; comparación explícita de dominios enteros, precisión/escala y longitud; afinidad SQLite y conversiones no demostrables permanecen desconocidas. PostgreSQL: referencias a objetos con spans, restricciones acotadas, deferrability, REINDEX. Riesgos de reconstrucción y restricciones por dialecto; no constituyen prueba de datos, bloqueo o duración.
- RF-12/13: diff PostgreSQL y relacional distingue certeza y transición de tipo, conserva compatibilidad con snapshots sin metadata de dominio y revalida archivos; revisión de ledger revalida bytes. No se afirma eliminación en ausencia parcial.
- RF-14: dependencias de migraciones con grupos de ciclos exactos, orden dependencias-primero solo si no hay ciclos ni referencias sin resolver; incluye archivos sin aristas, excluye referencias dentro del mismo archivo de los ciclos entre archivos. Las referencias preservan spelling exacto y no presuponen equivalencia de quoting.
- RF-15: política strict/regression-only, baseline vinculado a scope/config y ruleVersion, identificadores de finding con archivo/ordinal/hash/span/rationale; excepciones ambiguas, vencidas y críticas no habilitan ejecución. Nuevo CLI engine-static-gate e integración engine-project/engine-policy en Control Center.

Evidencia acotada: Node 22.16.0, TypeScript 5.8.3, compilación aislada strict/noUncheckedIndexedAccess de los blobs exactos type-transition.ts (b5d8ef92b2726c312ab6663099e483de792e849d), static-policy-gate.ts (01de5c4e0840b6223d24dcf9856cf1142fbd10e7), risk-guidance.ts (4a4dc397ce4f51c3d093bae0c1ee7d44aa263622), con funciones/tipos de dependencia extraídos. node:test aislado: inicialmente 8 PASS/1 FAIL; se corrigió expectativa BIGINT UNSIGNED → BIGINT a mixed (pierde valores superiores, gana negativos), 9 PASS/0 FAIL. La expectativa quedó corregida también en el test versionado. No equivale a ejecutar tests del repositorio ni acredita M2.G. Tests de integración y ciclos de migraciones incorporados, NOT_RUN.

Bloqueantes: Git checkout sin resolución DNS; pnpm no disponible (registry EAI_AGAIN). Planes externos F: inaccesibles, se utilizaron los versionados. Pendientes: cierre por criterio RF-07–15, fixtures de validación por motor (constraints/locks/partial commit), completar y comprobar UX de drift/severidad/navegación, ledger por framework, ejecución de suite/formato/typecheck/coverage/benchmark, CI de SHA exacto y validaciones host aplicables. No reducir gates. Manifest 0.1.1 preservado para evitar publicar sin autorización; sin PR parcial, AutoMerge ni release. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

## M2 — checkpoint de continuidad 2026-12-03 UTC

Rama `feat/m2-static-intelligence-020`; base `1af4281700248e355ea7f2fc7a19fc668903273e`; último commit de código `0e0f92d73e2cd89fb6cfdc86c076bdedb2d5956f`.

- RF-13.1/13.2: `041b37f28e52db59a5a1de33b81d9db633ed343d` integra proyecciones nativas declaradas en engine-framework (CLI y Control Center) con binding exacto de motor/versión y comprobación de identidad nativa; estados failed/unknown no se ocultan ante duplicados; no se cuenta como match una identidad duplicada. La UI muestra estado dirty y heads sin inferir historial completo. Tests de integración agregados, NOT_RUN.
- RF-14.1/14.2 y RF-15.2: `e3b6915cab0ce745fb3ad1a657d6c5d58e997506` impide ordenar dependencias de migraciones ambiguas por ordinal o SQL desconocido; expone nodos aislados, orden estático de frameworks cuando es posible y proyección localizada al Control Center. Gate de proyecto bloquea orden desconocido. Tests agregados, NOT_RUN.
- RF-08.2/09.2/10.2/11.2: `0e0f92d73e2cd89fb6cfdc86c076bdedb2d5956f` incorpora fixtures reales de restricciones, conversiones, índices fallidos y commits implícitos en harnesses existentes de PostgreSQL, MySQL y MariaDB (NOT_RUN). SQLite: `tests/m2-sqlite-semantics.test.mjs`, blob exacto `a45c1876fb7fa7d4e3175b52bce6140d3d2afaf4`, cotejado con git hash-object. `node --test` en Node 22.16.0 / SQLite 3.49.1: 5 PASS, 0 FAIL, sobre archivo idéntico al versionado. Evidencia acotada a semántica nativa, no calificación del adapter o de M2.

Pendientes: cobertura completa de RF-07–15; semánticas nativas de ledger no cubiertas, drift/severidad/navegación y accesibilidad de UI, integración y validación exacta del conjunto. Checkout local sigue bloqueado por DNS; pnpm no disponible; planes F: inaccesibles. Formato, build, typecheck, suite integral, coverage, benchmark, CI, Extension Host e Installed VSIX E2E NOT_RUN para este HEAD. No se modifican protecciones, manifest 0.1.1 ni autoridad de ejecución. No se abre PR parcial. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO; PR_CREATED=NO; AUTOMERGE=NO.

### M2 — Continuity checkpoint (2026-12-03, owner formatting preserved)

- Owner formatting commit `5e59c4a` retained as ancestor.
- `b3ed810`: final source/manifest/ledger revalidation for native and
  declared framework reviews; guarded catalog reads; canonical server row
  digests and sorted dependency identities. The `CANONICAL_ROW_DIGEST`
  marker prevents comparison with historical noncanonical captures; recapture
  both baselines instead of claiming false drift.
- `b1d1b79`: localized severity and drift-category filters, stable original
  source row indexes, component digest identities and standalone ledger
  findings/counts in Control Center. Filters affect display only; exported
  summaries retain the bounded unfiltered projection and remain nonexecutable.
- Added regression candidates for input binding, order-independent MySQL and
  MariaDB snapshots, ordinal changes, localization, filter identity, exports
  and standalone ledger findings. Full build, formatting, tests and engine
  qualification remain NOT_RUN for these commits.
- Prior SQLite semantic smoke evidence remains limited to its five standalone
  tests; it is not a qualification result for the new HEAD.
- Remaining: native framework coverage, static rule and policy completeness,
  full four-engine qualification, installed VSIX and host checks. No version
  change, release, PR or automatic merge authorized by this checkpoint.
  CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO;
  PR_CREATED=NO; AUTOMERGE=NO.

### M2 — ledger y reproducibilidad del gate (2026-12-03)

- RF-13.1/13.2: `177f73b` incorpora proyección explícita de filas Goose
  (id, version_id, is_applied). Orden por id; último estado observado por
  versión; ordinales aplicados, revertidos y no listados, versiones ajenas
  y fila inicial. No se presupone historial completo ni checksum.
  go-migrate distingue el sentinel -1 de una versión aplicada.
  Las revisiones nativas verifican identidad de rutas y versiones; Control
  Center muestra el estado en EN/es-AR/pt-BR.
- RF-15.2/M2.G: `8a72009` revalida conjunto de archivos y hashes después
  de evaluar la política; el gate expone configSha256, sourceSetSha256,
  policySha256 y evaluatedAt cuando hay política. Conserva la autoridad
  exclusivamente estática, sin ejecución SQL ni autorización de release.
  Pruebas agregadas de repetibilidad, modificación de bytes, archivos
  nuevos, proyección parcial, estados nativos y rechazo de datos inválidos.
- Validación integral NOT_RUN: nuevo intento de git ls-remote falló por DNS
  (Could not resolve host github.com); pnpm y Prettier no disponibles.
  No se acredita formato, build, tests, cobertura, benchmark, CI, matriz
  real ni host/VSIX del HEAD. No se modifica la exigencia de los gates.
- Pendientes: aceptación de RF-07–15 y M2.G, formatos/checksums nativos
  no cubiertos y comprobaciones E2E. Mantener rama acumulativa, sin PR
  parcial ni publicación. Manifest 0.1.1 preservado.
  CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO;
  PR_CREATED=NO; AUTOMERGE=NO.

### M2 — DDL, drift y registro de riesgos (2026-12-03)

- Mandato del owner: implementar y publicar el código completo en la rama
  acumulativa sin detenerse por la falta de herramientas locales. El owner
  ejecutará formato y validaciones en F:/persistivo y publicará correcciones.
  No confundir implementación con aceptación ejecutada.
- `bf61ef1`: RF-07/08/10/11/14. Clasificación conservadora de DDL,
  opciones de collation/charset/engine y cambios de nulabilidad; predicados
  DML ya no activan falsos hallazgos de DDL. Límites de escala por dialecto.
  Renombrado de tabla transfiere identidad de dependencias; referencias con
  esquema ambiguo y DROP múltiple permanecen unsupported.
  RULE_VERSION 1.3.0 invalida baselines y waivers anteriores para decisiones
  actuales. No reinterpretar evidencia histórica como vigente.
- `f4cbc5e`: RF-12/14. Prioridad estática de revisión de drift para
  PostgreSQL y catálogos relacionales, filtros por prioridad y categoría,
  referencias de catálogo no resueltas en el grafo y tabla accesible.
  Ausencia parcial sigue desconocida; prioridad no equivale a pérdida
  observada. Protección adicional del root en revisión de drift PostgreSQL.
- `fc8514c`: RF-10/15. Registro de reglas relacionales compartido con
  descriptores versionados y confianza cualitativa; detalles de reglas
  en Control Center con allowlist exacta y etiquetas localizadas.
  ALTER TABLE de opciones no afirma reconstrucción efectiva.
- Nuevas regresiones agregadas para DDL, límites, rename, drift, grafo y
  descriptores; ejecución integral NOT_RUN. Formato, typecheck, build,
  suite, coverage, benchmark, matriz real y host/VSIX pendientes de
  evidencia del owner. Mantener gates y umbrales existentes.
- No se acredita todavía la totalidad de RF-07–15/M2.G. Pendientes:
  reconciliar cobertura nativa y casos límite restantes, integración y
  aceptación de la rama exacta. Manifest 0.1.1 preservado; sin PR parcial.
  CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO;
  PR_CREATED=NO; AUTOMERGE=NO.

### M2 — paquete integrado de código candidato (2026-12-03 UTC)

Rama `feat/m2-static-intelligence-020`; SHA del código `dad34184ab958c4bd54dbbce6d0e3cebcdff4394`; base actual consultada `1af4281700248e355ea7f2fc7a19fc668903273e`. Sin PR. Se conservaron los commits y formato del owner. Implementaciones acumulativas de esta sesión:

- RF-12.3: `503ef43`, navegación a snapshots originales con slots privados del host, digest y longitud, rechazo de cambios/traversal; export redacted y UI en tres idiomas.
- RF-13.1/13.2: `60095ce`, cobertura v2 parcial/declarada del ledger, ausencia parcial NOT_LISTED, discontinuidades de rangos y binding de identidad Prisma; cobertura legacy explícitamente no verificada; sin inventar checksums ni autorizar escritura.
- RF-08/09/10/11: `1c71054`, constraints compuestas, FK inline, CHECK restringido, NULLS NOT DISTINCT, DEFERRABLE, collation, validación de ADD COLUMN NOT NULL y unique index; backfill exige asignación y predicado compatibles. RULE_VERSION 1.4.0.
- RF-14: `ccce05d`, grafo combinado de declaraciones y referencias SQL, origen de aristas, ciclos, orden conservador, navegación a span/línea de la fuente con slots acotados.
- RF-15: `155de01`, baseline v2 con excepciones activas registradas; una excepción revocada/expirada no puede quedar grandfathered en regression-only. V1 se interpreta como histórica, no comparable. Hashes y evaluación visibles.
- RF-07/10/11/14: `9f03586`, rechazos de DML incompleto y conflictos INSERT, ciclo de vida de índices PostgreSQL/SQLite y secuencias MariaDB con identidad separada; decisiones de excepciones redacted en UI.
- RF-08/12/14/M2.G: `2f4ac15`, fingerprint de fuente PostgreSQL declarado y digest opcional de default, comparabilidad conservadora y diferencias de componentes; incertidumbre por esquema de índice; prueba de módulo instalado en Extension Host.
- RF-14/15/M2.G: `b07541b`, alcance desconocido bloquea orden también en frameworks; prueba CLI de expiración en cuatro motores.
- RF-07/11/15: `dad3418`, alcance cualitativo de hallazgos y span exacto en export declarado, sin datos observados ni autorización de SQL.

Se agregaron pruebas positivas y negativas para cada ampliación. Los límites del subset son intencionales: SQL no modelado queda unsupported/inconclusive; no se deduce equivalencia de quoting/search path, no se afirma disponibilidad ni autenticidad de metadata parcial, no se habilita ejecución ni se infiere downtime, pérdida o integridad observada. Snapshots PG históricos sin fingerprint siguen siendo comparables solo como declaraciones no verificadas, con limitación explícita.

Implementación candidata integrada por área; no se acredita que el 100 % del alcance esté libre de pendientes o regresiones: falta contrastar la paridad y el comportamiento exactos mediante suite, host/VSIX y matriz real. No se realizaron las validaciones reservadas por el owner en F:/persistivo. CHECKLIST: IMPLEMENTADO indica código y pruebas incorporados para el subset documentado, no un PASS. No marcar casillas de aceptación ni cambiar el manifest 0.1.1; no abrir PR ni habilitar AutoMerge. Los planes externos no son accesibles desde esta sesión; copias versionadas preservadas.

CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO; PR_CREATED=NO; AUTOMERGE=NO. Formato, typecheck, build, suite, cobertura, benchmark, motores reales, host/VSIX y CI del SHA de código: NOT_RUN.

### M2 — ledger, tipos y orden estático (2026-12-03)

Rama `feat/m2-static-intelligence-020`. Base validada por owner: `13c536977c7be2d7e4513776600ce4363de2cbfb`; código de esta sesión: `3ffe92378e23a8026efdda0cad2bb204da09ed53`.

- RF-13.1/13.2: `native-ledger-state.ts`, `liquibase-ledger.ts` y `product-result.ts`: TypeORM admite proyección v2 con cobertura parcial/declarada; ausencia parcial = NOT_LISTED. TypeORM, Liquibase y Goose preservan discontinuidades de rango observadas sin afirmar que faltan migraciones ni historial completo. UI Goose usa tabla localizada existente. V1 continúa como legacy-unverified; nunca se inventan checksums. Regresiones en `native-ledger-state.test.mjs` y `m2-native-engine-ledger.test.mjs`.
- RF-08.1/12.2: `type-transition.ts` y `relational-catalog.ts`: comparación de dominios NUMERIC de PostgreSQL con escala negativa o mayor a precisión, exclusivamente metadata estática; los límites de DECIMAL y longitud CHAR/VARCHAR de MySQL/MariaDB se verifican también al importar snapshots. No amplía la gramática de ejecución ni demuestra ausencia de truncamiento o rewrite. Regresiones en `type-transition.test.mjs` y `relational-catalog.test.mjs`.
- RF-14.1/14.2/15.2: `relational-risk.ts` bloquea orden cuando dos definiciones simultáneamente activas comparten identidad aun sin consumidores; DROP seguido de CREATE sigue siendo ciclo de vida distinto. Propagación por unknownOrdinals al gate y vista existentes. Regresiones en `relational-risk-regressions.test.mjs` y `m2-static-gate-cli.test.mjs` para los cuatro perfiles.

Estado: IMPLEMENTED para los cambios descritos, no VALIDATED. Formato, compilación, tests nuevos, suite, coverage, benchmark, matriz real, CI y host/VSIX: NOT_RUN en el nuevo SHA. El artefacto 0.1.1 y validaciones Windows/SQLite/VSIX acreditados por el owner pertenecen exclusivamente a `13c5369`. Checkout directo sin DNS; conector remoto operativo; planes externos F: no accesibles, se consultaron copias versionadas. No se acredita cobertura exhaustiva de RF-07–15/M2.G; resta reconciliar todos los criterios y verificar integración exacta. No se modifica versión ni autoridad de ejecución, no PR, merge ni release. M2_IMPLEMENTATION_COMPLETE=NO; M2_CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

### M2 — integración de snapshots y revalidación de evidencias (2026-12-03)

Código de referencia: `a5f013e1feb82fde078909e7d400f9be0e683fe7`, rama acumulativa sin PR. RF-08.1/12.2: `catalog.ts` permite escalas negativas exclusivamente en descriptores NUMERIC/DECIMAL acotados de PostgreSQL, integrando la comparación de tipos con snapshots normalizados sin ampliar el parser ejecutable; regresión en `schema-diff.test.mjs`. RF-12.1/12.3/M2.G: `metadata-analysis.ts` comparte revalidación de bytes y root con resumen legacy y vista central PostgreSQL; `postgres-catalog-view.ts` verifica también capturas importadas después de proyectar. Regresión en `m2-drift-source.test.mjs` comprueba que bytes diferentes con mismo hash normalizado no sustituyan el binding original.

Estado IMPLEMENTED para estos cambios; validaciones NOT_RUN. No se afirma cierre integral de M2 ni se promueve ninguna evidencia histórica al nuevo SHA. Planes externos F: no accesibles; sin cambio de versión, PR, merge ni publicación. M2_IMPLEMENTATION_COMPLETE=NO; M2_CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

### M2 — integración offline de evidencia, frameworks y scope (2026-12-03)

Rama `feat/m2-static-intelligence-020`; HEAD inicial `f675ac4d9eb7cddfc5e0b430dcb4fe13fc431280`; último SHA de código `f3cc3e8a48161481eb267f1a59a0ff4e331e8aad`. Commits publicados sin reescribir historia:

- `f1b0cbf`: revisión integrada de ledger, snapshots y dependencias de catálogo en cuatro perfiles; vinculación de bytes, motor/versión y fingerprint. Correcciones de revalidación de schemaSummary y engine-ledger.
- `5400eb9`: política estática común para migraciones de directorio y frameworks, y proyecciones nativas; estados dirty, múltiples heads, gaps, ausencia y discrepancias.
- `74fc0d5`: slots privados de navegación a snapshots y selección del proyecto offline; scope de baseline de framework estable ante cambios de SQL y del listado de migraciones.
- `d9c6ab3`: detalle de drift redactado, filtros de la UI, conteos de ledger y comando CI engine-framework-gate.
- `f3cc3e8`: wrapper de política v3 vinculado al scope para excepciones integradas; legacy-unverified y partial no permiten inferir NOT_APPLIED, solo NOT_LISTED. Se conserva lectura de v1/v2 y declaración explícita declared-complete.

RF-12.1–12.3, RF-13.1–13.2, RF-14.1–14.2, RF-15.1–15.2 y M2.G: ampliaciones de implementación concretas. Los módulos de riesgo RF-07–11 preexistentes permanecen integrados. Nuevas pruebas `tests/m2-integrated-review.test.mjs` y `tests/m2-integrated-framework.test.mjs`, más regresiones de ledger legacy. No se afirma aceptación ni cobertura exhaustiva. No se traslada PASS de SHAs históricos.

Validaciones de este SHA: formato, typecheck, build, tests, coverage, benchmark, CI, matriz real, host/VSIX = NOT_RUN. El checkout directo del entorno asistente está bloqueado por DNS, pero el desarrollo remoto se efectuó mediante el conector. La infraestructura histórica del owner sigue intacta. No se pide volver a configurar ni probar paquetes intermedios.

Pendiente de implementación/reconciliación: cerrar explícitamente la cobertura de casos nativos restantes de todos los frameworks en el gate integrado (incluyendo fixture de Prisma, TypeORM y Liquibase por dialecto), integrar capturas PostgreSQL con identidad de origen demostrable sin inventar fingerprint, y reconciliar exhaustivamente RF-07–15/M2.G. Después congelar versión/manifests/CHANGELOG/README/metadata 0.2.0; la calificación local definitiva es independiente. No se declara cierre antes de resolver estas brechas.

```ini
ENVIRONMENT_READY=YES
TEST_DOCUMENTATION_COMPLETE=YES
M2_IMPLEMENTATION_COMPLETE=NO
M2_CODE_COMPLETE=NO
VERSION_TARGET=0.2.0
RELEASE_CANDIDATE_READY_FOR_QUALIFICATION=NO
QUALIFICATION_GO=NO
PRODUCTION_GO=NO
PUBLICATION_AUTHORIZED=NO
PR_CREATED=NO
```

### M2 — continuation after 791e679 (2026-12-03)

Code head `335791f1d64cbb2cddfb207cf40824c5f94d484e`: PostgreSQL capture v2 and drift integration (`cd9ebbb`), seven-framework/four-engine matrix (`83434fc`), additional PostgreSQL metadata (`81985a6`), integrated before/after catalog graphs and fields (`7262057`), manual alternatives in three locales (`3e6514c`), installed VSIX integrated fixture (`335791f`). README in English, Spanish and Portuguese and unreleased changelog updated. Prior screenshot evidence is identified as historical.

PostgreSQL source fingerprint binds the exact approved TLS profile (host, pinned IP, port, database, role, schema and CA digest), not a certified server identity. External capture v2 is declared/unverified; imported v1 remains supported. Capture snapshots allow up to 5 MiB; ledger and other integrated snapshots retain 1 MiB. Captures preserve omission counts in the comparison contract. Field-level drift and source links remain redacted in the panel. No new execution authority.

Tests implemented for integrated matrix, metadata changes, source binding, localized projection, alternative guidance and installed host. They are NOT_RUN for this revision. Direct checkout remains unavailable because of DNS. No historical PASS is promoted. Version remains 0.1.1; do not mark qualified or publish. Reconcile exact-head compile/format and remaining functional gaps before freezing release metadata. No PR or merge.

### M2 — candidato 0.2.0 y evidencia local (2026-12-03)

Commit validado por el owner: `44f12e5a6f1cfea7a18a3128758b211740179691`, versión entonces 0.1.1. Windows 989 PASS / 991 tests, 0 FAIL, 2 SKIP de plataforma; core 97.50% líneas, 92.09% ramas, 97.05% funciones; benchmark 355.76 ms mediana/361.58 ms máximo; 28/28 combinaciones estáticas. Linux/WSL: calidad, cobertura, benchmark, matriz real de cuatro motores y TLS PASS. Installed VSIX Linux PASS en 1.147.0 y 1.149.0; 281 archivos por host; SHA256 `eb7c9ed5bb2c34548e5095953bedeacbed870726022875d781de29554230eb92`. Fuente: logs de terminal suministrados por el owner. Ver [registro de aceptación](../ACCEPTANCE_CHECKLIST.md) y continuidad para alcance y limitaciones. No trasladar estos PASS al nuevo SHA.

Desde esa evidencia se incorporaron `f04ecee3` (policy v2 configurada, scope estable, ledger redacted), `f27b7564` (detalle ledger en panel, fingerprint y paridad de drift CLI/UI) y `314989bb` (regresiones). `203d38c2` prepara manifest 0.2.0, acceptance pendiente, CHANGELOG y README EN/ES/PT. No se publica ni autoriza release. Aceptación exacta del nuevo candidato, formato, tests, runtime, VSIX, CI y revisión humana pendientes. SQL no soportado conserva clasificación conservadora, sin autorización de ejecución. No se certifica cobertura fuera de los contratos documentados. La calificación debe realizarse sobre SHA limpio, no sobre una mezcla de revisiones. Los baselines v2 de directorio previos al candidato deben regenerarse por el nuevo scope semántico; v1 conserva su binding. No se accedió a planes externos F:.

## M3 — checkpoint posterior a validación local (2026-12-03)

Código `00b76d031b37c1602a6af4c35232c9cf8254369e` (ver [continuidad](../CONTINUITY_STATE.md)): RF-16–23 EN_CURSO, incorporados autoridad separada, intents/receipts por recurso, fixtures cuatro motores con precisión decimal nativa en servidores, snapshots PostgreSQL enlazados, clasificación de errores, exclusión interproceso, recuperación y trazabilidad. Nuevas regresiones NOT_RUN. No marcar PASS ni cerrar M3.G, no incrementar manifest ni abrir PR parcial.


## M3 — integración acumulativa posterior (2026-12-03)

Rama `feat/m3-isolated-rehearsal-030`. Checkpoint previo a la actualización de documentación: `c17e7f69adccaabdf2d332cc3fb6462ca49f170f`. Desde 00b76d03 se incorporaron: binding de plan y orden observado; revalidación de fuente SQLite y publicación atómica; reconciliación PostgreSQL de snapshots y journal; cancelación de transporte; intent/result de cleanup aprobado; probes de constraints; snapshots fallidos persistidos; riesgos y estados en Control Center; CLI con challenge exacto; entrypoints de operador unificados; ENOSPC y harness real de interrupción post-provisioning para PostgreSQL/MySQL/MariaDB. La actualización posterior incluye correcciones al harness y documentación. Consultar HEAD exacto antes de validar.

Las nuevas suites y harnesses están escritos pero NOT_RUN en este HEAD. No se transfiere el PASS del owner sobre el checkpoint anterior. No se afirma cierre integral de RF-16–23: falta demostrar cobertura completa de fallos durante create (antes de receipt final), equivalencia de los entrypoints y comportamiento instalado de Control Center. Windows interrupted cleanup sigue bloqueado por diseño. No se publicó 0.3.0, no se abrió PR ni se cambió manifest. No solicitar otra validación parcial al owner.

M3_CODE_COMPLETE=NO; M3_IMPLEMENTATION_COMPLETE=NO; QUALIFICATION_GO=NO; RELEASE_CANDIDATE_READY_FOR_QUALIFICATION=NO; PRODUCTION_GO=NO; PUBLICATION_AUTHORIZED=NO.


## M3 — candidato 0.3.0 para calificación del owner

Checkpoint de código `8d8f4a3b895be494f211cf628f72fe62226b07d9`, rama `feat/m3-isolated-rehearsal-030`. El alcance de implementación RF-16 a RF-23 se encuentra incorporado en la rama; matriz de trazabilidad y límites en [contratos M3](../M3_ISOLATED_REHEARSAL.md). El manifest candidato es 0.3.0 y la aceptación queda pendiente. Las casillas de aceptación de RF y M3.G permanecen sin marcar porque no se ha ejecutado la calificación sobre este candidato. Los registros de checkpoints anteriores son históricos, no el estado vigente. No hay PR, merge ni publicación. Instrucciones: [M3-CANDIDATE.md](../tests/M3-CANDIDATE.md).

## M3 — calificación local aceptada (0.3.0)

RF-16–23: subset implementado y sometido a calificación local integral Windows/WSL más revalidación TLS/VSIX. M3.G local PASS. Referencia del candidato funcional y evidencias: [../CONTINUITY_STATE.md](../CONTINUITY_STATE.md). Las entradas anteriores NOT_RUN y pendientes son históricas. Se autoriza PR con AutoMerge condicionado a CI obligatorio; publicación todavía pendiente. Los límites funcionales del subset y el bloqueo de cleanup Windows interrumpido permanecen vigentes. No se declara producción general ni soporte ilimitado de SQL.


## Continuidad de implementación

La rama acumulativa incorpora código M9 de fixtures, runtime, journal, cleanup, backup/restore nativos y operaciones CLI/UI. Ver [continuidad](../CONTINUITY_STATE.md) y [checklist](CHECKLIST.md) para trazabilidad y límites. No equivale a cierre de M9 ni M6–M10; aceptación pendiente, sin release intermedia.
