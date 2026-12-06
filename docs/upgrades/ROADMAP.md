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
| M9   | 1.0.0                      | SQL Server y MongoDB                        | M8          |
| M10  | 1.0.0                      | Enterprise Intelligence & Automation       | M6–M9       |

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

## M10 — Enterprise Database Intelligence & Automation (alcance aprobado)

- RF-47: portfolio multiproyecto y multimotor, políticas organizacionales reutilizables y health/history por scope.
- RF-48: comparación metadata-only entre entornos, regresiones, impacto transitivo y remediación exclusivamente revisable.
- RF-49: automatización de gates, API versionada y exportación consolidada; evidencia declarada nunca autoriza release.
- RF-50: MCP local de solo lectura y contrato de integración Harness ArmoTuSitio IDE; no ejecución, credenciales ni red implícita.
- M10.G: código, UI/CLI/MCP, integración real y regresiones de RF-47–50; aceptación independiente de M6–M9.


## Continuidad de implementación

La rama acumulativa incorpora código M9 de fixtures, runtime, journal, cleanup, backup/restore nativos y operaciones CLI/UI. Ver [continuidad](../CONTINUITY_STATE.md) y [checklist](CHECKLIST.md) para trazabilidad y límites. No equivale a cierre de M9 ni M6–M10; aceptación pendiente, sin release intermedia.


### Reconciliación de alcance candidato 1.0.0

Los incrementos de RF-25, RF-41, RF-45/46 y RF-47–49 registrados en [CONTINUITY_STATE](../CONTINUITY_STATE.md) agregan invariantes, revisión nativa y gates, sin cambiar los criterios de salida ni acreditar las casillas. M6–M10 siguen abiertos hasta completar código restante y calificación exacta.


RF-41, RF-45.2 y RF-46.2–46.4: ampliaciones candidatas en [continuidad](../CONTINUITY_STATE.md). RFC independientes [SQL Server](../M9_SQLSERVER_RFC.md) y [MongoDB](../M9_MONGODB_RFC.md). Los criterios originales de salida se conservan; ningún PASS nuevo.


RF-41/43, RF-45/46, RF-47–50 y M8: ampliaciones acumulativas descritas en [continuidad](../CONTINUITY_STATE.md). Conservados todos los criterios de cierre y las casillas de aceptación; sin PR intermedio.


### Incremento de implementación 1.0.0

RF-41/43: proveedor Prisma vinculado a migration_lock.toml cuando existe, rechazo de incompatibilidad y navegación a las fases descubiertas mediante slots privados del host. RF-45.2: tipos y constraints inline T-SQL con gramática acotada, detección de declaraciones contradictorias, índices duplicados y separadores CR/CRLF/LF. RF-46.2: comparación conjunta de capturas MongoDB con catálogo y semántica documental vinculados, sin perder cambios de opciones; contrato reutilizado por Enterprise. RF-47–49: versiones de entorno incompatibles explícitas, historial agregado, límites de portfolio/salida y export JUnit fail-closed. Se preserva el alcance y los gates; nuevas pruebas escritas, ejecución NOT_RUN. Código previo a este commit: `4f1aec1886a51132389d397674eae899604fe34f`. No se certifica cierre integral ni se abre PR parcial.


### Implementación acumulativa 1.0.0 — código c0267ae

RF-41/43: fases Flyway repeatable incluidas sin inferir down, ledger nativo de reruns y selección vinculada; RF-45/46: historial M9 paginado y revisión de journal, riesgos de transición de validators e índices MongoDB, proyecciones de aprobación/entorno. RF-47/48: clasificación de regresiones por cobertura, dependencias desconocidas e impacto. M8: aceptación verifica hashes exactos de los siete consumidores y evidencia TLS M9. Se incorporan regresiones; validación local reservada al owner, NOT_RUN. No se altera el alcance de salida, no se certifica CODE_COMPLETE ni se solicita validación intermedia. Sin PR ni release parcial.

RF-48/RF-50: corrected asymmetric metadata coverage semantics and workspace identity binding for the MCP session; regression tests added. No scope reduction or qualification promotion.

RF-45/46 and M7: archive transfer now rejects corrupt or unbound captures before destination provisioning; journal parsing and history cancellation strengthened. Original criteria remain intact.

M6/M7/M10: create-only configuration publication preserves a shared root identity across review and publication and rechecks bound inputs immediately before linking. No qualification promotion.

M8: enforce local reviewed-source scope before merge as well as publication, and require exact-SHA local matrix evidence in acceptance preparation. Four Quality check names and artifact reuse remain unchanged.


### Continuity — M6 phase dependency integration (2026-12-04)

Framework phase review now combines declared and SQL-derived forward dependencies and reviews Down exports in reverse order with an explicitly unknown baseline. Missing Down exports and uncertain parser scope are represented as unknown; no rollback or execution authority is inferred. Control Center exposes the phase-specific results. Regression written; exact-head execution NOT_RUN. CODE_COMPLETE=NO; all existing qualification and publication requirements remain in force.

### RF-45.2 / RF-47–49 candidate integration

SQL Server dependency review retains ambiguous definitions instead of resurrecting their identity after a third CREATE, exposes unique forward candidates as unresolved, and projects dependency diagnostics in Control Center. Enterprise timelines expose version changes and reject ambiguous timestamps; strict coverage gates block uncomparable transitions. JSON, Markdown, JUnit and Control Center carry the result. Regression tests written, exact-head NOT_RUN; CODE_COMPLETE=NO. No PR or release.

### RF-46.2 — document definition drift

New document projections retain optional exact validator/index definition digests, cross-check them against full catalog captures, and detect changes to index options (including unique partial-filter changes) and array-item validator constraints. Older projections remain readable; unavailable legacy hashes do not establish a change. Array item interpretation remains partial, not an executable migration contract. Regression tests added; exact-head NOT_RUN. CODE_COMPLETE=NO; no publication authorization.

### M8 distribution byte verification

Marketplace and Open VSX now independently download the exact published version and compare its SHA-256 with the already qualified VSIX. A duplicate is not accepted as a distribution receipt without matching public bytes; visibility retries are bounded, redirect destinations restricted, and a mismatched package fails without overwrite or repack. Successful jobs retain per-registry JSON receipts as separate workflow artifacts. GitHub Release retains its six existing assets. Registry availability and any registry-side repackaging remain external qualification requirements. Tests written; actual publication and exact-head validation NOT_RUN; no authorization granted. CODE_COMPLETE=NO.

### RF-41/43/45.2 — SQL Server phase workbench

The existing phase selection, preview, create-only publication, discovery and Control Center contracts now accept SQL Server 2022 explicit SQL exports. Seven framework selection contracts share the restricted T-SQL inspector, statement spans, transaction groups, redacted forward/rollback dependencies and unknown coverage. Native discovery covers Flyway, Prisma, go-migrate and the supported two-directive Goose subset; Goose rejects GO inside combined phases. Prisma's provider lock binds SQL Server explicitly. The discovery confirmation reuses its original workspace identity and rechecks inventory before publication. No new runtime execution authority. Tests written; exact-head qualification NOT_RUN; CODE_COMPLETE=NO.


### Continuidad acumulativa M8–M10 — 2026-12-05

Rama única `feat/m6-m8-integral-product-delivery`. Código hasta `0ed14f09055d0c8c72f5e7bc4f8448c42de317a4`, más la proyección UI y documentación de este commit. Sin PR parcial, merge ni publicación.

| Requisito | Implementación integrada | Regresión / calificación |
| --- | --- | --- |
| M8.05–07 | Descarga pública exacta, receipts Marketplace/Open VSX y dossier consolidado ligado a versión, SHA del VSIX, source/merge SHA y runs; no se repaqueta. | `tests/registry-artifact.test.mjs`, `tests/distribution-dossier.test.mjs`; publicación real NOT_RUN. |
| RF-45.2, RF-46.2 | Capturas con binding exacto de envoltorio, digest de metadata, clasificación según cobertura del lado ausente y dependencias SQL Server no resueltas. Riesgos nativos SQL Server por constraints deshabilitados/no confiables e índices deshabilitados; política documental MongoDB. | `tests/m9-sqlserver-catalog.test.mjs`, `tests/m9-mongo-document.test.mjs`, `tools/relational/test-m9-source-real.mjs`; NOT_RUN. |
| RF-45.3/46.3, M7.02 | Guard de identidad persistente, temporales verificados, revisión de intentos de cleanup ligada al journal y digest de destino; calificación nativa de caída abrupta del proceso sintético tras mutación observada y recuperación con nueva aprobación. | `tests/m9-journal.test.mjs`, `tools/relational/test-m9-crash-recovery.mjs`, matrices M9; NOT_RUN. |
| RF-47–49 | Findings tipados y ligados a scope/objeto; acciones de revisión sin autoridad, riesgos de catálogo y ciclos/dependencias desconocidas, epochs contiguos por versión y timestamps de comparación; JSON/Markdown/JUnit/UI. | `tests/m10-portfolio-projection.test.mjs`, `tests/m10-enterprise.test.mjs`; NOT_RUN. |
| M8.01–04 | Preparación de acceptance exige ahora los dos marcadores de crash recovery además de las matrices, upgrade del VSIX y contratos nativos previamente requeridos. | `tests/v1-acceptance-preparation.test.mjs`; NOT_RUN. |

Los cambios de implementación no constituyen aceptación: sigue pendiente la reconciliación exhaustiva del paquete contra todos los RF/RNF, el formato/compilación y las regresiones integradas. Checkout directo sigue bloqueado por DNS, pnpm/Prettier no disponibles; no se inventan resultados ni se delega validación intermedia. El owner conserva la validación integral final. No se certifica código completo ni se altera `release/acceptance.json`.

```ini
VERSION_TARGET=1.0.0
M8_CODE_COMPLETE=NO
M9_CODE_COMPLETE=NO
M10_CODE_COMPLETE=NO
CODE_COMPLETE=NO
OWNER_LOCAL_VALIDATION=PENDING
QUALIFICATION_GO=NO
PRODUCTION_GO=NO
PUBLICATION_AUTHORIZED=NO
PR_CREATED=NO
```


### RF-47–50 / M8 transport and policy hardening — 2026-12-05

MCP initialization is single-flight; malformed readiness notifications and unsupported pagination or ambiguous tool envelopes cannot open a ready session or invoke a tool. Enterprise chronology uses fixed-width UTC timestamps and the drift threshold is applied to every observed transition in a contiguous version epoch, not just the latest transition. Registry byte receipts reject contradictory Content-Length and non-identity Content-Encoding, even for a matching digest. Regression tests added to the existing suites. Exact-head execution NOT_RUN; no qualification, acceptance, PR or release authority is granted. CODE_COMPLETE=NO. Baseline `deb269f1a93e529aba6b752604215098bd342da7`.


### RF-41/43 — Prisma provider binding

Prisma native discovery now emits phase selection schema 3, binding the exact migration_lock.toml SHA-256 or observed absence to the derived migration directory. Review and re-publication recheck provider and lock bytes; added, removed or modified locks invalidate the review. Legacy schema 1/2 selections remain readable without implying provider binding. The Control Center exposes the bound provider/digest/absence in three locales; regression covers CLI-shared review, changed bytes, wrong provider and formerly absent locks. No new execution authority. Tests written, exact-head NOT_RUN. CODE_COMPLETE=NO; no PR or release.


### RF-45.2 — typed T-SQL data observation

Added bounded redacted projections for explicitly schema-qualified literal INSERT VALUES (including multiple rows), UPDATE assignments, DELETE and single-table SELECT, with cardinalities, scalar categories and restricted equality/IS NULL predicates. Complex expressions, joins, SELECT INTO, unknown schema, variables and ambiguous statements remain lexical/unknown; no imported SQL execution. Qualified SELECT dependencies now participate in impact and framework review. CLI and Control Center expose the typed observations; regressions include unsupported grammar, redaction, dependency and locale cases. Exact-head validation NOT_RUN; CODE_COMPLETE=NO. No change to runtime or release authority.


### RF-41/43/45/46/50 — installed integration and native output integrity

The installed v1 smoke now exercises Prisma provider binding and mutation rejection, typed T-SQL data review with read dependencies and three-locale redacted rendering, and MCP malformed readiness rejection. Native SQL Server and MongoDB metadata transport now decodes bounded stdout bytes with fatal UTF-8 before normalization; duplicate MongoDB frames and malformed bytes are rejected. Regression tests written, execution NOT_RUN. No changes to release gates or authority. Prior implementation HEAD: `24b4faf37b29ea2c452aa43311e63100c26b213b`. CODE_COMPLETE=NO; owner validation pending; no PR or release.



### RF-39/41/43 — framework onboarding and native discovery publication

Added one localized onboarding entry for the database wizard and all seven framework paths, reusing existing editor operations and source slots. Native discovery preview/publish is now a shared adapter with CLI parity, root identity, exact report/ledger/source digest consent and create-only publication. Regression coverage includes stale approval, no overwrite and localized routing. No execution authority or acceptance changes. Code written; owner execution pending.


### RF-39/41/43 — manifest publication parity

Explicit SQL selection and local Liquibase changelogs share a create-only digest approval adapter across CLI and UI. The approval binds the workspace identity, exact selection/changelog bytes and SQL manifest; publication rechecks immediately before linking and refuses stale, cancelled, cross-workspace and duplicate publication. The old read-only CLI commands retain output compatibility. New preview/publish commands and adversarial tests are written; owner execution pending. No execution or release permission granted.


### RF-45.2 / RF-46.2 — redacted index and dependency evolution

Mongo catalog comparisons expose individual index changes; missing collections remain unknown at index level, and absence under partial inventory is not deletion. Document comparisons retain both previous and current dependency observations, including unknown disappearance and changed declared-field status. SQL Server risk changes respect missing-side coverage and propagate possible dependency impact even when only risk metadata changed. CLI and localized Control Center share the same results; stale Prisma and approval errors have localized closed diagnostics. Tests written; owner execution pending. No execution or publication authority.


### RF-47–49 — historical policy observations

Organization policy now evaluates known critical/high counts throughout each contiguous version epoch, not only its most recent snapshot. Per-snapshot observations retain exact timestamps, drift, coverage and verdict; the gate exposes blocked observation totals while keeping epoch-level violations deduplicated. Markdown and Control Center show the historical observations and scoped impact contexts; JUnit and MCP inherit the same non-authorizing aggregate. Tests written; owner execution pending. No release authority.


### RNF-04/06/10 / M8.03 — exact local qualification binding

The qualification process rechecks clean exact source identity after installed testing and after final artifact verification; oversized child output cannot qualify even on exit zero. Local Windows/WSL verification logs now retain the actual verified VSIX digest and source-bound JSON receipt. Acceptance rejects contradictory stage markers and missing/mismatched local VSIX evidence. Existing gates and owner approval remain mandatory. Installed smoke now exercises native discovery preview and actual create-only publication. Tests written; owner execution pending. No PR/release or code completion claim.


### RF-45.2 — bounded static savepoint review

The SQL Server batch and framework reviewers distinguish explicit savepoints and partial rollback from full rollback, with case-sensitive digest identities, scope isolation, conservative handling of duplicate/unknown names and rollback-invalidated later savepoints. UI exposes bounded redacted observations in all existing locales. This is static review only; no runtime authority. Regression written; owner execution NOT_RUN. No release or PR.

### RF-47–50 / RNF-04 — exact enterprise observation and transport attribution

Historical missing dependencies now block the exact observation where they are present, even when repaired later; epoch violations remain deduplicated. Incompatible environment versions retain scope and both capture timestamps in JSON, Markdown and the localized Control Center. MCP validates optional initialization, ping and tool metadata without breaking the minimal legacy handshake, and bounds the serialized wire response rather than the unescaped report alone. Regression tests written, NOT_RUN. No change to execution or release authority; CODE_COMPLETE remains NO. Baseline a373ad0bc328e5419e78fc6b1be3c3c94919030e.

### RF-41.3/41.4 / RF-45.2 — exact phase coordinates and multi-target dependency review

Goose native sections now retain the parser's exact offsets, reused by both discovery and explicit phase review (including CRLF and indented directives). T-SQL dependency review observes every bounded DROP TABLE target, including the exact IF EXISTS form, rejects ambiguous lists without partially invalidating known definitions, and enforces the source limit before constructing line offsets. Tests written, owner execution NOT_RUN; no new execution authority or acceptance. Baseline 055f87410f5c2b347272748ba93b0c17ba76f0fb.

### M8 / RNF-06 — unambiguous local VSIX receipt

Local Windows/WSL validation labels the final verified artifact receipt explicitly. Acceptance preparation rejects missing, malformed, duplicate or conflicting labelled receipts instead of selecting any matching JSON from noisy test output. Exact source/digest checks and all owner/operator/visual gates remain unchanged. Goose directive offsets explicitly reject absent match indices. New regressions NOT_RUN; no release or qualification authorization.

### RF-45.2 / RF-45.4 — SQL Server native component-level catalog drift

Native metadata captures now preserve separate redacted digests for tables, columns, composite indexes, checks and foreign keys. Component identity is scoped to its owning table; member ordering is canonical without losing ordinal metadata. CLI and the localized Control Center expose individual changes and preserve transitive impact. Legacy digest-only snapshots remain readable; missing components under partial coverage or a legacy snapshot are UNKNOWN. Duplicate components and missing names in native captures fail closed. No execution or publication authority. Regression tests written; integral local validation pending. Baseline 13dbbb9f9134475d1a28e92f303bbf10e763d6f4.

### RF-41/43/45/46/50 / RNF-11 — workspace identity across interactive reviews

Framework discovery, explicit phases and manifest publication now retain the original workspace identity before host prompts through review, approval, create-only publication and final review. M9 catalog/static review and Harness MCP configuration preview accept the same pre-prompt binding. Replacing a selected directory cannot redirect these operations to another workspace. CLI signatures remain backward compatible. Adversarial regression tests added; exact-head tests not run. No change to release or runtime authority; CODE_COMPLETE remains NO. Baseline 67ba00b4ba0d218d13538948b1a7ee4e224d2e78.

### RF-46.2 — index visibility and wildcard dependency review

Native MongoDB projections retain hidden index state (including explicitly unknown malformed metadata). Comparison reports hide/unhide as review-only operational changes without inferring loss of uniqueness or TTL enforcement. Legacy projections without visibility remain readable. Native wildcard key patterns are identified and never mapped to an exact declared field dependency. The localized Control Center exposes these diagnostics and retains collection identity in dependency changes. Regression tests written; execution NOT_RUN. No authority or acceptance change. Baseline e164953c8615000e9f9b91bc7f89a2ba1bb5540d.

### RF-47–50 — scoped unresolved dependency edges and historical coverage

Enterprise comparisons retain each unresolved consumer-to-target edge and its exact before/after observation instead of only a deduplicated missing-target count. Historical observations expose the original consumers, scope, environment and timestamp in JSON, Markdown and the three-locale Control Center. A complete later observation following a partial baseline is explicitly blocked by strict history coverage. Aggregate gate compatibility and non-authorizing semantics remain unchanged. Regression tests written; NOT_RUN. Baseline 7750739e335b299a82b7899a590f8a228a53824b.

### RF-41.1/41.4 / RF-45.2 — SQL Server native Liquibase changelog parity

The existing restricted local XML/YAML/JSON SQL-file changelog parser now accepts exact SQL Server versions. SQL Server exports use the existing schema-2 phase contract, not an incompatible legacy relational manifest. CLI preview identifies the create-only destination; the Control Center offers SQL Server in the same localized onboarding flow and navigates to the bound phase review. Missing rollback remains UNKNOWN; MongoDB, remote includes, entities and arbitrary native programs remain rejected. Existing four-engine manifest behavior is preserved. Added three-format, exact-byte approval, duplicate publication, source mutation, redaction and UI regressions; NOT_RUN. Baseline 715cb36721e364c972f7b9baad3332f2ece393fe. No PR/release or completion claim.

### RF-41.2/41.4 / RF-45 — native revision phase exports for Alembic and TypeORM

The existing manifest preview/publish use case now accepts a strict native-revision-phase-selection draft (schemaVersion 1, engine/version, framework, revisions). Alembic revision/down_revision/depends_on/path/down and TypeORM name/timestamp/path/down entries bind explicit Up and optional Down SQL, with graph/timestamp ordering, global path uniqueness and exact source digests. All five SQL engines share schema-2 phase review, CLI create-only publication and localized editor onboarding; MongoDB and executable ORM modules remain excluded. Legacy PostgreSQL forward-only native-manifest stays compatible. Shared editor manifest workflow removes duplicate routing. Matrix and stale Down approval regression tests written; NOT_RUN. Baseline 765825ef78d53599f697185305ed75fe8e766d20. No release or qualification authority.

### M7/M8 — installed qualification for native phase and catalog changes

The installed VSIX smoke now exercises create-only Alembic and Liquibase SQL Server phase publication, exact phase review, component-level SQL Server drift, MongoDB wildcard/hidden index review and scoped enterprise unresolved dependency edges. Three-locale projections are checked for canary redaction. The v1 artifact verifier requires the corresponding receipts at both editor versions (including upgraded installs); historical releases are unaffected. All tests remain NOT_RUN in this environment; no acceptance or release authority changed. Baseline 4b554eb4660d9cfbf4b7685b3765d1f69fa38021.

### RF-41.2 / RF-41.4 — Alembic declared head graph reconciliation

Review of current Alembic head metadata now distinguishes declared terminal revisions, their ancestors, redundant ancestor heads, missing graph links and cycles. Head alignment is review-only, never proof of applied history; unknown imported revision identities remain redacted. Integrated static policy includes graph and head discrepancy diagnostics, and the three-locale Control Center exposes ordinal observations. Regression tests written, not executed. Baseline 972607ba3f19bc82ee998adf8537cec7782f99ac. No release authority.

### RF-41.1 — explicit Liquibase rollback phases

Phase-aware XML/YAML/JSON import accepts one declared local rollback SQL file and binds Up/Down bytes to existing create-only approval across five SQL engines. Forward-only legacy APIs remain strict. Duplicate, escaping, remote or arbitrary declarations rejected. No execution or rollback verification claim; regression tests NOT_RUN. Baseline c55c98d6225174cd41263ed031527dab340f21a1.

### RF-45.2 / RNF-04 — broader fixed SQL Server catalog metadata

The catalog-only source program now includes type schema, identity seed/increment (not current value), computed column definition/persistence, generated/hidden columns, temporal history identity, index options and replication flags. Left joins retain index headers where no ordinary column is exposed. All raw metadata stays inside the redacted normalization boundary. Component grouping uses indexed table lookup and set membership instead of repeated global scans. Regression written; native server verification and full validation NOT_RUN. Baseline be607293ea5131502251bc8e287ff3784d70b397. No execution or release authority.

### RF-47/48 — component-level catalog evidence in enterprise comparison

SQL Server enterprise projection retains a separate optional canonical component digest. Direct component-only changes are detectable even with unchanged historical table digest; absent legacy component coverage is explicitly unknown and produces metadata collection guidance, never a fabricated drift event. JSON, Markdown and localized Control Center retain this distinction. Regression written, NOT_RUN. Baseline cdb8753d79d77fbbe3941b684a80d762765b432a. No publication authority.

### RNF-01/04/11 / RF-48 — bound source capture and comparable component coverage

Relational and M9 source adapters retain the host-selected workspace identity before any interactive profile/client prompts. DNS/connect approvals and source authority bind the workspace; replaced directories fail before credentials or external connection. M9 capture refuses redacted output exceeding the existing import size contract. Strict enterprise comparison now rejects asymmetric component coverage even when inventories declare completeness. Regression tests written; NOT_RUN. Baseline 8b3da5406027b8c988ef331ee214ec3d716c483c. No production or publication authorization.

### RF-50 / RNF-04 — bounded MCP framing and explicit read-only tool contracts

MCP uses one fixed-size request buffer with independent output frames instead of quadratic concatenation for fragmented input. Concurrent direct-handler tool calls are bounded to one active review. Generated descriptors declare read-only/non-destructive/local hints and the same filename grammar enforced by the adapter. Workspace mismatch is distinguished from invalid JSON at stdio transport; injected root bindings must match. Added exact-limit and fragmented-input regressions; NOT_RUN. Baseline 8473cf6a4ed796292c8883a1d374a648da2e73d1. No runtime, provider or release authority.

### RF-46.2 — index metadata interpretation boundary

MongoDB native analysis explicitly records whether index options were interpretable. Malformed boolean, TTL or filter metadata remains unknown in risk comparisons rather than masquerading as relaxed uniqueness or removed retention policy. Exact definition digests and valid visibility observations remain reviewable; the localized Control Center exposes unknown metadata. Legacy projections remain readable. Regression written, NOT_RUN. Baseline f9e004314807558efaf6085eb42247ab16445322. No execution or release authority.

### RF-41/43/45.2 — native ledger visibility and installed rollback integration

Phase review now projects native current-state metadata and ledger coverage/rank gaps in all three Control Center locales instead of hiding results outside generic ledger findings. SQL Server framework review retains the original workspace across interactive selection. Installed smoke covers the explicit local Liquibase rollback workflow and preserves the distinction between declared and verified recovery. Regression written, NOT_RUN. Baseline c12cb89673077b018a07d089df3aabbb1e410f6e. No release authority.


### Cierre de código 1.0.0 — M6–M10 — 2026-12-05 ART

Código hasta `fcb3b72ae5bf6f40c6e41af80841c791e01f9826` en `feat/m6-m8-integral-product-delivery`. Sin PR, merge ni release. Esta entrada separa el código completo de un producto calificado: la validación local integral del owner y la calificación siguen pendientes.

Correcciones de esta sesión, todas encontradas ejecutando el producto real:

- `a119028`: se restauró el typecheck estricto (literales, familia de motor, QuickPick y narrowing de clausura), se alinearon tres tests desactualizados y se normalizó el formato.
- `5a8136b`: la tabla de soporte de frameworks se reconcilió con la discovery nativa.
- `bbd6c24`: `mongosh --file` rechaza el `await` de nivel superior. Los programas internos MongoDB (rehearsal y metadata) ahora corren dentro de una única función async.
- `7d2d253`: el binario oficial `sqlservr` trae la file capability `cap_net_bind_service=ep`. Con `cap-drop ALL` y `no-new-privileges` fallaba con exit 126. Ahora se concede solo `NET_BIND_SERVICE`, y las políticas de target y live verifican exactamente ese conjunto: CapBnd = 0x400, CapAmb = 0, y CapEff/CapPrm en 0 o 0x400.
- `fcb3b72`: `realpath` devuelve la unidad en mayúscula, y VS Code, las shells e `import.meta.url` pueden entregarla en minúscula. Con eso se rechazaban raíces CLI/MCP y la ruta del CLI del Harness. Un único `localPath` alimenta ahora `rootGuard`, todas las comparaciones de raíz seleccionada y la ruta de proyecto de la extensión.

Evidencia ejecutada en este entorno. No sustituye la validación del owner y no es calificación:

- Windows, Node v24.22.3 (no es el pin 22.16.0), cwd con unidad en minúscula, sobre `fcb3b72`: `format:check`, `typecheck` y `build` PASS; suite 1306 tests, 1299 pass, 0 fail, 7 skip (solo POSIX).
- WSL Ubuntu, Node v22.16.0, sobre `fcb3b72`: suite 1306 tests, 1302 pass, 0 fail, 4 skip.
- Sobre `fcb3b72` (Windows): coverage gate exit 0, 98.00 % de líneas y 90.23 % de branches (umbral 80); benchmark offline exit 0. Sobre `a119028`: `qualify-candidate.mjs` exit 0 (VSIX 1.0.0 local).
- M9 MongoDB real, `mongo:8.0.13@sha256:cf340b1e5283843c63eb12999922f20c463ae31285f746d30f05dcc21cd1d47c`, sobre `bbd6c24`: STANDALONE_FIXTURE, INDEPENDENT_RESTORE, SINGLE_NODE_REPLICA y CRASH_RECOVERY, todas PASS.
- M9 SQL Server real, `16.0.4315.2@sha256:11927f5edc5122658e90b3a80ee36e8aef779310bf771415c1d89271859c73fd`, sobre `7d2d253`: DEVELOPER_FIXTURE, INDEPENDENT_RESTORE y CRASH_RECOVERY, todas PASS, exit 0, sin contenedores propios residuales.
- Contratos externos (seis consumidores y Harness) con Node 22.16.0: PASS.
- NOT_RUN aquí: runners TLS de origen M9 (falta `sqlcmd` en WSL), matriz Docker M3–M5, TLS MySQL/MariaDB, Extension Host e Installed VSIX con los pines exactos, upgrade desde el asset oficial 0.5.0, y CI del SHA exacto. `release/acceptance.json` permanece pending.

```ini
VERSION_TARGET=1.0.0
M6_CODE_COMPLETE=YES
M7_CODE_COMPLETE=YES
M8_CODE_COMPLETE=YES
M9_CODE_COMPLETE=YES
M10_CODE_COMPLETE=YES
CODE_COMPLETE=YES
OWNER_LOCAL_VALIDATION=PENDING
QUALIFICATION_GO=NO
PRODUCTION_GO=NO
PUBLICATION_AUTHORIZED=NO
PR_CREATED=NO
```

