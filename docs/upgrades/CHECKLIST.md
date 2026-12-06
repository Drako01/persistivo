# Persistivo — Checklist integral de implementación y aceptación

**Actualización M5 (2026-12-04):** candidato 0.5.0 con Windows y WSL PASS sobre `8c191ba478ace5c97c0d8196cfb321a83068c40b`; M5.G local PASS para el alcance soportado. [Evidencia del owner](../CONTINUITY_STATE.md) y [trazabilidad](../M5_EVIDENCE_QUALITY.md). Quality exact-head y publicación pendientes. Se preservan los criterios RF individuales para reconciliación detallada; M6 no iniciado en esta rama.

**Revisión:** 2026-12-03 | **Roadmap:** [ROADMAP.md](ROADMAP.md) | **Mandato:** [PROMPT_MAESTRO.md](PROMPT_MAESTRO.md).

Esta matriz contiene 167 criterios del roadmap. El estado inicial es **POR_RECONCILIAR**, no significa que el código falte: existen capacidades y evidencia previa en main/PRs #29–33. No marcar nada automáticamente. El baseline del 03/12/2026 es main fe6bfe6b820147ef972f71a323d69c029c13d005, release v0.1.1 y cuatro checks Quality SUCCESS. Consultar HEAD real, documentación, test y artefacto antes de acreditar.

## Estados y formato obligatorio

POR_RECONCILIAR = sin clasificación actual; PENDIENTE = falta código; EN_CURSO = implementación iniciada; IMPLEMENTADO = código y tests presentes pero calificación incompleta; PASS = criterio acreditado; FAIL = prueba ejecutada falló; BLOCKED = impedimento real con acción; NOT_RUN = gate no ejecutado; UNSUPPORTED = capacidad fuera de soporte explícito, sin simular PASS; N/A = exclusivamente fuera de alcance con ADR y aprobación. Solo marcar [x] para PASS acreditado (o N/A explícitamente autorizado, con razón). Mantener los estados y evidencia históricos; no reemplazar FAIL por NOT_RUN.

Cada registro de evidencia: ID | estado | fecha UTC | SHA exacto | PR/issue | comando/test | entorno/engine/version | resultado y enlace/artefacto | limitaciones/acción. Usar la sección de registro al final. Un PASS de otro SHA se reutiliza solo si el alcance y dependencias no cambiaron y se justifica comparabilidad; release requiere exact artifact. Registrar gate humano por nombre/rol y entorno, no inventar aprobación. Sin pruebas o autoridad suficientes, PRODUCTION_GO=NO.

## Checklist operativo

- [ ] **M0.01** — Validar licencia MIT, publisher armotusitio, manifest, metadatos, enlaces de repositorio y nombres; conservar identidad aprobada y versionar ADR de cambios. | Estado: POR_RECONCILIAR
- [ ] **M0.02** — Consolidar AGENTS, PRODUCT_SCOPE, ARCHITECTURE, ENGINE_SUPPORT, MIGRATION_MODEL, REHEARSAL_RECOVERY, DATA_INTEGRITY, SECURITY_PRIVACY, EVIDENCE, UX_UI, TEST_STRATEGY, CLI_CI_RELEASE, ECOSYSTEM, ROADMAP, ACCEPTANCE_CHECKLIST y CONTINUITY_STATE; no sustituir evidencia histórica. | Estado: POR_RECONCILIAR
- [ ] **M0.03** — Verificar branding original: logo, iconos PNG 128/256/512, Activity Bar SVG monocromo, variantes, tokens, moodboard, fuentes y capturas reales; prohibido estilo retro o rediseño no autorizado. README EN/ES/PT-BR honesto y consistente con capacidades. | Estado: POR_RECONCILIAR
- [ ] **M0.04** — Establecer mapa código↔RF/RNF↔tests↔UI/CLI↔evidencia; reconciliar HEAD/PR/CI/release y anotar pendientes, bloqueantes y decisiones. Validar links internos y ausencia de credenciales. | Estado: POR_RECONCILIAR
- [ ] **M0.G** — Salida: documentación versionada, decisiones explícitas, backlog trazable y marca preservada; sin recrear repositorio ni código existente. | Estado: POR_RECONCILIAR
- [ ] **RF-01.1** — Detectar roots/subproyectos y configuraciones declaradas; selector explícito, estado y storage por ProjectId, rutas canónicas Windows/POSIX, límites de descubrimiento. | Estado: POR_RECONCILIAR
- [ ] **RF-01.2** — Invalidar resultados, planes y consentimientos al cambiar root/config/engine/archivos; rechazar mensajes stale por projectId/runId y preservar contexto al navegar. | Estado: POR_RECONCILIAR
- [ ] **RF-01.3** — Probar multi-root, monorepo, cambios concurrentes, symlinks, roots virtuales/no confiables, aislamiento de historial y errores recuperables. | Estado: POR_RECONCILIAR
- [ ] **RF-02.1** — Configurar directorios/manifest explícitos, orden por adapter, up/down separados; registrar SHA-256 de bytes reales, archivo relativo, ordinal, tamaño y procedencia. | Estado: POR_RECONCILIAR
- [ ] **RF-02.2** — Detectar duplicados, gaps según framework, nombres ambiguos, archivos faltantes, cambios entre revisión y ejecución; leer con límites y protección de identidad/rutas. | Estado: POR_RECONCILIAR
- [ ] **RF-02.3** — Probar orden numérico, LF/CRLF exacto, codificación inválida, exceso de archivos/bytes, TOCTOU y fuente modificada; navegar a ubicación exacta desde UI. | Estado: POR_RECONCILIAR
- [ ] **RF-03.1** — Mantener registry tipado por familia/version/capability, contrato de adapters y perfiles explícitos; separar declarado, observado y no soportado. | Estado: POR_RECONCILIAR
- [ ] **RF-03.2** — Detectar versión real solo mediante probe aprobado; bloquear mismatch de engine/version/config/driver y fallar cerrado ante operaciones no calificadas. | Estado: POR_RECONCILIAR
- [ ] **RF-03.3** — Probar dispatch independiente y matriz de capacidades; mantener compatibilidad con PostgreSQL existente al agregar adapters. | Estado: POR_RECONCILIAR
- [ ] **RF-04.1** — Lexer/parser acotado por dialecto, source spans, comentarios, strings, quoted identifiers, dollar quotes, delimitadores y batch boundaries; nunca split(';'). | Estado: POR_RECONCILIAR
- [ ] **RF-04.2** — AST/modelo tipado para DDL/DML admitido; separar análisis parcial de compilación ejecutable. Clasificar funciones/SQL dinámico, privilege, filesystem y networking como bloqueados si no son demostrablemente seguros. | Estado: POR_RECONCILIAR
- [ ] **RF-04.3** — Probar inputs malformados/hostiles, escapes, múltiples statements, Unicode y profundidad/size; ningún SQL ambiguo obtiene permiso de ejecución. | Estado: POR_RECONCILIAR
- [ ] **RF-05.1** — Modelo versionado con schema/table/column/type/default/nullability, constraints, indexes y FK; identifiers calificados, scope, fuente, completeness y digest. | Estado: POR_RECONCILIAR
- [ ] **RF-05.2** — Captura local/import y catálogo PostgreSQL metadata-only mediante consultas allowlisted, least privilege, aprobación DNS/TLS y versión exacta; no filas de negocio. | Estado: POR_RECONCILIAR
- [ ] **RF-05.3** — Normalizar sin perder semántica de quoting/case/tipo/orden; omitir/redactar metadata sensible. Probar catálogo real, permisos parciales y snapshots corruptos. | Estado: POR_RECONCILIAR
- [ ] **RF-06.1** — Un clic sobre icono Activity Bar abre/revela el WebviewPanel en área central; jamás dashboard Side Bar/Secondary Side Bar ni segundo clic. Singleton, command alternativa, dispose/reopen, conservar selección y foco. | Estado: POR_RECONCILIAR
- [ ] **RF-06.2** — Completar nueve vistas: Overview, Migrations, Schema, Environments, Rehearsal, Integrity, Recovery, Evidence y Settings. Cada vista con estado vacío/cargando/error/partial/stale/blocked/cancelled/success, acción primaria contextual y navegación a código. | Estado: POR_RECONCILIAR
- [ ] **RF-06.3** — Mantener branding forest/mint/amber y referencia directa de Vivativo; layout responsive, jerarquía, acciones claras, tablas/grafos accesibles, filtros, búsqueda y feedback real. No rediseñar identidad ni usar mockups retro. | Estado: POR_RECONCILIAR
- [ ] **RF-06.4** — Host bridge con schemas, allowlist, CSP nonce y validación de workspace trust; no secretos en webview, no comandos/red automáticos, evitar focus theft en dialogs. | Estado: POR_RECONCILIAR
- [ ] **RF-06.5** — E2E real: clic físico, tab central, singleton, cambio de proyecto, cierre/reapertura, teclado, export, aprobación y cancelación; capturas reales con datos sintéticos, comparación visual y revisión humana con Vivativo. | Estado: POR_RECONCILIAR
- [ ] **M1.G** — Salida: análisis offline y catálogo seguro, navegación central real, core sin IO y pruebas positivas/negativas de RF-01–06. | Estado: POR_RECONCILIAR
- [ ] **RF-07.1** — Clasificar DROP TABLE/COLUMN, TRUNCATE, alteraciones destructivas y efectos dependientes del dialecto; source span, ruleVersion, severidad, alcance y rationale. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-07.2** — Diferenciar riesgo potencial, efecto observado y desconocido; incluir alternativas manuales seguras y fixtures de false positives (comentarios/strings/identifiers). | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-08.1** — Detectar narrowing, precision/scale, conversiones, NOT NULL, defaults y cambios de collation según dialecto/version; no deducir rewrite sin evidencia. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-08.2** — Generar precondiciones explícitas de validación/backfill; probar límites numéricos, valores nulos, truncamiento y conversions con fixtures por motor. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-09.1** — Detectar cambios PK/FK/unique/check, acciones ON DELETE/UPDATE, validación diferida, índices y constraints compuestos; representar dependencias. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-09.2** — Probar duplicados, huérfanos, null semantics y restricciones nuevas con control positivo/negativo; unsupported no equivale a validado. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-10.1** — Reglas versionadas sobre creación/remoción/rebuild, concurrent index, online DDL, lock/rewrite e implicit commits; explicar límites por engine/version. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-10.2** — Requerir observación acotada en sandbox para afirmar tiempo/bloqueo; no estimar downtime productivo. Probar casos de índice inválido y partial commit. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-11.1** — Detectar UPDATE/DELETE amplio, predicate incierto, backfill masivo, transformaciones irreversibles y orden incorrecto; no ejecutar en análisis. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-11.2** — Proponer preconditions e invariantes explícitas; probar where, joins/CTE no soportadas, nulls y operaciones ambiguas sin falsos PASS. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-12.1** — Diff determinista added/removed/changed/unknown entre snapshots comparables; validar engine, scope, completeness y fingerprint. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-12.2** — Comparar objeto/campo, tipo/default/constraint/index/orden/foreign key; rename solo con evidencia explícita. No tratar falta de permiso como eliminación. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-12.3** — UI con filtros, severidad, navegación a origen y export; fixtures de drift real, metadata parcial y snapshots no comparables. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-13.1** — Importar ledger o metadata read-only con semántica nativa de framework; reconciliar version, ordinal, checksum disponible, status/dirty y múltiples heads. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-13.2** — Detectar pendientes, duplicados, reordered, checksum changed y gaps reales; no inventar checksum faltante ni editar ledger. Probar ledger parcial/corrupto y diferencias de herramientas. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-14.1** — Construir grafo de FK, objetos y dependencias de migraciones con origen/resolución; detectar cycles, referencias no resueltas y alcance desconocido. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-14.2** — Orden topológico solo cuando evidencia permite; bloqueo ante ciclo relevante. Vista grafo y alternativa tabular/teclado, source navigation y tests deterministas. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-15.1** — Registry versionado de rules/severity, rationale, confidence cualitativa y policy; waivers explícitos con owner, reason, expiry, rule/scope/hash. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **RF-15.2** — Nunca permitir waiver de seguridad/ownership; invalidar excepciones stale. Gate strict y regression-only trazable, tests de expiración y manipulación. | Estado: IMPLEMENTADO (candidato 0.2.0; aceptación exacta pendiente)
- [ ] **M2.G** — Salida: riesgo, ledger, diff y dependencia reproducibles; no ejecutar SQL, no confundir inferencia estática con prueba runtime. | Estado: IMPLEMENTADO (gate integrado v2, políticas scoped, ledger y drift detallados; aceptación exacta pendiente)
- [ ] **RF-16.1** — Tipos separados SourceReadOnly y OwnedDisposable; offline default, fuente metadata-only opcional; ningún path de escritura a origen, producción o compartido. | Estado: POR_RECONCILIAR
- [ ] **RF-16.2** — Perfiles por proyecto/engine, aliases SecretStorage, aprobación separada DNS/conexión y TLS; sin auto-red, no SQL arbitrario en fuente. | Estado: POR_RECONCILIAR
- [ ] **RF-16.3** — Probar credenciales sin permiso de write, identidad equivocada, fuente caída, ACL parcial y rechazo de target/source interchange. | Estado: POR_RECONCILIAR
- [ ] **RF-17.1** — PostgreSQL/MySQL/MariaDB: trusted local Docker, imagen/version/digest exactos, no descarga implícita, IDs/nonce/labels/receipt privado; SQLite: archivo nuevo propio y realpath/file identity. | Estado: EN_CURSO
- [ ] **RF-17.2** — Aislamiento sin host mounts, docker socket, privileged, host networking o egress no verificado; rol mínimo, límites CPU/RAM/disk/tiempo según capacidad real. | Estado: POR_RECONCILIAR
- [ ] **RF-17.3** — Rechazar contexto remoto, imagen desconocida, permisos excesivos y recursos preexistentes; comprobar ownership antes de ejecutar y cleanup. Tests de colisión y target reemplazado. | Estado: EN_CURSO
- [ ] **RF-18.1** — Plan canónico con proyecto, hashes, orden, statements tipados, engine, image digest, fixture/seed, límites, riesgos, cleanup y recovery; digest y expiry. | Estado: EN_CURSO
- [ ] **RF-18.2** — Dos etapas: aprobar provisioning, verificar target concreto y aprobar ejecución ligada a su identidad. Mostrar plan exacto y cambios; rechazo o stale no ejecutan. | Estado: EN_CURSO
- [ ] **RF-18.3** — Probar edición de SQL/config/target/policy, doble clic, expiración, cancelación y manipulación de plan; CLI no interactiva exige política explícita equivalente. | Estado: EN_CURSO
- [ ] **RF-19.1** — Dataset determinista con seed/clock/hash, tenants, órdenes, pagos, FKs, nulls, precisión, duplicados y límites; baseline good y variantes negativas. | Estado: EN_CURSO
- [ ] **RF-19.2** — Generar únicamente dentro del target verificado, registrar exclusiones y precondiciones, presupuesto de filas/bytes. No copiar dumps/PII; comprobar repetibilidad. | Estado: EN_CURSO
- [ ] **RF-20.1** — Compilar solo subset tipado permitido, revalidar bytes/identidad/role antes de statements; ejecutar orden exacto y journal de intent/result por statement. | Estado: EN_CURSO
- [ ] **RF-20.2** — Respetar transaction groups, savepoints, expected SQLSTATE, DDL no transaccional/concurrent index e implicit commit; detener ante error inesperado o estado incierto. | Estado: EN_CURSO
- [ ] **RF-20.3** — Timeout, cancelación, bounded stdout/stderr, no shell/auto retry/replay. Distinguir error SQL, transporte, disconnect y unknown; pruebas reales de atomicidad y partial commit. | Estado: EN_CURSO
- [ ] **RF-21.1** — Capturar schema e invariantes baseline, checkpoints y post; hashes, scope, adapter version, completeness y evidencia por fase. | Estado: EN_CURSO
- [ ] **RF-21.2** — Reconciliar efectos esperados/observados, detectar no comparabilidad, registrar resultado parcial sin PASS. Probar estado alterado y snapshot fallido. | Estado: EN_CURSO
- [ ] **RF-22.1** — Cancel propio por AbortSignal/timeout con exclusión de reentrada, conservar journal e identificar operación incierta; no matar procesos ajenos. | Estado: EN_CURSO
- [ ] **RF-22.2** — Cleanup con identidad/ownership revalidado, solo recursos propios autorizados, no prune ni borrar por nombre; reportar residuos y acción segura. | Estado: EN_CURSO
- [ ] **RF-22.3** — Pruebas cancel during provisioning, SQL y cleanup; disco lleno, fallo de Docker, proceso terminado y target reemplazado. UI mantiene cancel y estado real visible. | Estado: EN_CURSO
- [ ] **RF-23.1** — Journal durable, chain/digests, intent antes del efecto y receipt host privado; distinguir interruption, cleanup pending, unknown y completed. | Estado: EN_CURSO
- [ ] **RF-23.2** — Detectar run stale, comprobar proceso original muerto e identidad exacta, nuevo consentimiento para cleanup. Nunca ejecutar SQL de nuevo ni usar journal importado como autoridad. | Estado: EN_CURSO
- [ ] **RF-23.3** — Probar abrupt exit y tampering por plataforma; Windows interrupted cleanup se mantiene bloqueado mientras no exista prueba segura equivalente. | Estado: EN_CURSO
- [x] **M3.G** — Salida: rehearsal real del subset calificado, approvals e isolation, journal y cleanup verificables; sin escritura a fuente incluso ante fallos. | Estado: CALIFICACIÓN LOCAL PASS; CI y publicación pendientes
- [ ] **RF-24.1** — Schema versionado y tipado para rowCount, nullCount, uniqueness compuesta, FK violations, ranges, constraints, aggregate sum/min/max y requiredObject; NULL y decimal explícitos. | Estado: CANDIDATO — DSL y constraints por motor; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-24.2** — Generar consultas allowlisted parametrizadas con identifiers validados; no eval, arbitrary SELECT o funciones del usuario; límites de datos y consultas. | Estado: CANDIDATO — allowlist y parámetros nativos; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-24.3** — UI/CLI config, preview y resultados por ID; probar operador no soportado, datos truncados, absent vs null, coerción y comparación exacta. | Estado: CANDIDATO — preview y resultados por ID; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-25.1** — Comparar keys sintéticas, conteos, valores seleccionados y hashes canónicos con orden/tipo/collation definidos; registrar scope y exclusiones. | Estado: CANDIDATO — proyección canónica; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-25.2** — Detectar pérdida, duplicación y alteración aunque conteos coincidan; no inferir integridad global. Tests con filas distintas de igual cantidad y precisión decimal. | Estado: CANDIDATO — regresiones de alteración; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-26.1** — Declarar preconditions, expectativa por fase y checks remaining nulls, duplicates, ranges y aggregate reconciliation; observar antes y después. | Estado: CANDIDATO — checkpoints por fase; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-26.2** — Probar backfill incompleto, concurrent/partial failure y segundo pase idempotente cuando declarado; no asumir backfill por código exit 0. | Estado: CANDIDATO — idempotencia y fallos parciales; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-27.1** — Distinguir rollback transaccional de down migration; down explícitamente authored y hash-bound, solo sandbox verificado con plan aprobado. | Estado: CANDIDATO — down explícito; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-27.2** — Comparar schema y data con baseline, tratar implicit commit/DDL parcial y pérdida irreversible; no generar rollback automático. | Estado: CANDIDATO — baseline y efectos parciales; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-27.3** — Pruebas reales successful rollback, expected rejection, down incorrecto, falta de datos, cancelación y unknown sin replay. | Estado: CANDIDATO — down incorrecto/destructivo y cancelación; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-28.1** — Crear backup únicamente de fixture propia, bounded bytes/timeout, digest, metadata y formato native por motor; nunca fuente real. | Estado: CANDIDATO — backup propio nativo; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-28.2** — Restaurar a segundo target recién creado y verificado con autorización independiente; comprobar schema, data, constraints, invariantes y hashes comparables. | Estado: CANDIDATO — recibo independiente y verificación; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-28.3** — Probar backup corrupto, restore incompleto, target mismatch, cleanup de ambos y storage exhaustion. No afirmar RPO/RTO productivos. | Estado: CANDIDATO — escenarios negativos de restore; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-29.1** — Selección explícita de compensating migration, source hashes, nuevas preconditions, target/plan y journal independiente. | Estado: CANDIDATO — compensación ligada a predecesor; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-29.2** — Verificar estado resultante e invariantes; recovery fallida permanece FAIL/INCONCLUSIVE. Probar efecto parcial y rechazo de compensación inventada. | Estado: CANDIDATO — regresiones de compensación; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-30.1** — Modelar expand, coexistencia, backfill, compatibilidad antigua/nueva y contract con gates explícitos y ventana declarada. | Estado: CANDIDATO — gates expand/contract; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-30.2** — Fixtures de consumidores antiguos/nuevos y evidencia Contractivo opt-in; bloquear contract si faltan checks obligatorios. No inferir compatibilidad de producción. | Estado: CANDIDATO — checks locales e importación Contractivo; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-31.1** — Fixture own-only con errores SQL, constraints, disconnect, cancel, partial DDL, timeout y crash; deterministic failure checkpoints. | Estado: CANDIDATO — fallos deterministas y abrupt checkpoint; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-31.2** — Registrar efectos durables, journal, recuperación posible e incertidumbre; testear no replay automático y cleanup exacto. | Estado: CANDIDATO — journal y cleanup sin replay; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-32.1** — Medir lock/wait/timeout/timing de fixture con conexiones propias acotadas, UTC/monotonic clock y versión/entorno. | Estado: CANDIDATO — medición UTC y monotónica; subset calificado localmente; CI pendiente; límites conservados
- [ ] **RF-32.2** — Probar contención real por engine y cancelación; diferenciar observación de estimación estática, no extrapolar SLA ni downtime. | Estado: CANDIDATO — contención y cancelación; subset calificado localmente; CI pendiente; límites conservados
- [x] **M4.G** — Salida: invariantes y recuperación comprobadas en fixtures reales, escenarios negativos y estados parciales sin ocultar. | Estado: CALIFICACIÓN LOCAL ACUMULATIVA PASS del subset; CI y publicación pendientes; ver CONTINUITY_STATE.md
- [ ] **RF-33.1** — JSON canónico con schemaVersion, run/project IDs, engine/version, config/source/fixture/plan hashes, target kind, timestamps, findings, observations, verdicts, recovery y cleanup. | Estado: POR_RECONCILIAR
- [ ] **RF-33.2** — Separar STATIC_RISK, OBSERVED y assertion verdict; reconciliar totals/completeness/omissions. Export Markdown/JUnit con escaping y sin falsos PASS. | Estado: POR_RECONCILIAR
- [ ] **RF-33.3** — Golden reports, version migration y validación de import; distinguir evidencia local no autenticada y calificación de release firmada. | Estado: POR_RECONCILIAR
- [ ] **RF-34.1** — Baseline explícito con digest; match por check/object/source y semántica, engine/fixture/seed/scope/adapter/policy comparables. | Estado: POR_RECONCILIAR
- [ ] **RF-34.2** — Clasificar introduced, existing, resolved, stable, new finding, changed-expectation y unknown; no atribuir causalidad a commit. | Estado: POR_RECONCILIAR
- [ ] **RF-34.3** — UI compare con motivos, filtros y source links; tests de no comparabilidad, fail preexistente, changed scope y run incompleto. | Estado: POR_RECONCILIAR
- [ ] **RF-35.1** — Storage por proyecto y schemaVersion, atomicidad donde soportada, límites por bytes/retención, validación y recuperación no destructiva de corrupción. | Estado: POR_RECONCILIAR
- [ ] **RF-35.2** — Búsqueda, filtros y drilldown de run/journal; import no confiable, archive removal exact-hash-bound y consentimiento. No borrar evidence crítica ni recursos físicos por retención. | Estado: POR_RECONCILIAR
- [ ] **RF-35.3** — Probar crash write, symlink, race, tampering, retention y permisos; preservar original y reportar partial history. | Estado: POR_RECONCILIAR
- [ ] **RF-36.1** — Política versionada de strict/regression-only; PASS, FAIL, INCONCLUSIVE, BLOCKED, SKIP, CANCELLED, UNSUPPORTED separados; estado de ejecución independiente. | Estado: POR_RECONCILIAR
- [ ] **RF-36.2** — Gate fail-closed para evidencia obligatoria ausente, limpieza pendiente, baseline incompatible o scope parcial; razones y exit codes estables. | Estado: POR_RECONCILIAR
- [ ] **RF-36.3** — Separar gate de ensayo local y release dossier con exact artifact/provenance/owner acceptance; no certificar producción con reportes sintéticos/importados. | Estado: POR_RECONCILIAR
- [ ] **RF-37.1** — SecretStorage/env efímero, redacción de DSN, SQL literals, schema/default sensibles, paths y errores; omitir si no se puede sanear, sin filas crudas. | Estado: POR_RECONCILIAR
- [ ] **RF-37.2** — Preview y confirmación de destino, atomic export, schema validation y límites; JSON/MD/JUnit con escaping y razón de omisiones. | Estado: POR_RECONCILIAR
- [ ] **RF-37.3** — Canary secrets en UI, clipboard, logs, stdout/stderr, reportes, history y artifacts; prueba de cancelación de export preserva revisión. | Estado: POR_RECONCILIAR
- [ ] **RF-38.1** — Resumen accionable por file/line/digest, regla, severidad, riesgo estático, observación, sugerencia y limitaciones; navegación al editor. | Estado: POR_RECONCILIAR
- [ ] **RF-38.2** — Comparar revisión con baseline, stale detection y export profesional; no editar SQL automáticamente ni publicar sin aprobación. | Estado: POR_RECONCILIAR
- [ ] **M5.G** — Salida: cada veredicto y gate tiene evidencia verificable, datos sensibles protegidos y comparabilidad honesta. | Estado: PASS local del alcance soportado; Quality y publicación pendientes. Ver evidencia exacta en CONTINUITY_STATE.md.
- [ ] **RF-39.1** — Inventariar comandos reales del CLI y mapear validate/analyze/plan/rehearse/compare/report/gate a use cases compartidos; mantener nombres y compatibilidad existentes. | Estado: POR_RECONCILIAR
- [ ] **RF-39.2** — Validar args/config, stdout machine-readable/stderr diagnóstico, exit codes y cancelación; no secreto en argv, network/owned sandbox opt-in separado. | Estado: POR_RECONCILIAR
- [ ] **RF-39.3** — Paridad UI/CLI sobre fixture y reports golden; probar help, invalid input, denied approval, unsupported y output parcial. | Estado: POR_RECONCILIAR
- [ ] **RF-40.1** — Ejemplos offline y sandbox opt-in para GitHub Actions; presupuesto, artifacts redacted, policy gates y least privilege; ningún secreto productivo. | Estado: POR_RECONCILIAR
- [ ] **RF-40.2** — Mantener Quality de Ubuntu/Windows/macOS e Installed VSIX E2E; inspeccionar nombres exactos del ruleset antes de merge. Reutilizar artifacts, cache y ejecutar pruebas locales primero. | Estado: POR_RECONCILIAR
- [ ] **RF-40.3** — Pruebas reales por motor en runners elegibles, salida fail-closed, workflow pinned SHA y recovery sin reintentar mutaciones. No neutralizar checks para ahorrar minutos. | Estado: EN_CURSO (runners M9 y scripts acumulativos escritos; CI real pendiente)
- [ ] **RF-41.1** — Flyway y Liquibase: discovery explícito, orden/repeatables y ledger metadata; cambiosets XML/YAML solo subset seguro, no includes remotos ni ejecución native implícita. | Estado: POR_RECONCILIAR
- [ ] **RF-41.2** — Prisma, TypeORM, Alembic, golang-migrate y goose: SQL exportado/manifest y native metadata; up/down separados, heads/dirty/IDs y checksums solo si existen. | Estado: POR_RECONCILIAR
- [ ] **RF-41.3** — Fixtures por formato: gaps, duplicate, version ambiguity, source changes y unsupported scripts. No ejecutar Python, TypeScript, ORM hooks o scripts importados. | Estado: POR_RECONCILIAR
- [ ] **RF-41.4** — UI onboarding por framework, mapeo de archivos/ledger y source spans, CLI parity; documentar alcance real por adapter y casos no soportados. | Estado: EN_CURSO (manifiesto create-only y onboarding seis motores, CLI/UI; paridad completa pendiente)
- [ ] **RF-42.1** — Envelope versionado producer/version/digest/scope/provenance/limitations; imports external-unverified, validar schema y tamper, sin permisos por evidencia. | Estado: EN_CURSO (envelope scoped; pruebas NOT_RUN)
- [ ] **RF-42.2** — Integrar opt-in: Noditrivo impacto, Probato PR review, Orquestivo CI, Vinculivo contexto (schema real), Contractivo consumidores, Vivativo entorno; cada adapter con contrato y tests contra consumidor real antes de afirmar integración. | Estado: EN_CURSO (seis adaptadores candidatos y runners de contratos nativos escritos, incluido Probato; calificación real pendiente)
- [ ] **RF-42.3** — Intercambio por archivos primero, APIs públicas solo si se justifican. Sin dependencia obligatoria, secretos, DB de terceros ni mutaciones en sus repositorios; distinguir producer-only de E2E. | Estado: POR_RECONCILIAR
- [ ] **RF-43.1** — EN/es-AR/pt-BR completos para comandos, errores, dialogs, settings, nueve vistas, documentación y ayuda; catálogo de keys, placeholders/plural/long strings. | Estado: POR_RECONCILIAR
- [ ] **RF-43.2** — Wizard por engine/proyecto/framework, configuración create-only revisada, manejo de credenciales, demo sintética y setup checks offline; acción siguiente clara. | Estado: EN_CURSO (onboarding por motor/framework, credenciales, checks offline y demo determinista seis motores con preview/create-only/verificación; calificación pendiente)
- [ ] **RF-43.3** — Validar flujo completo de instalación normal con datos sintéticos, capturas reales EN/ES/PT cuando proceda, enlaces públicos inmutables y troubleshooting; no mockups presentados como real. | Estado: POR_RECONCILIAR
- [ ] **RF-44.1** — PostgreSQL 16.16: conservar parser/runtime, metadata TLS, roles, typed DDL/DML, concurrent indexes, transaction groups, journal, backup independiente y recovery. | Estado: POR_RECONCILIAR
- [ ] **RF-44.2** — MySQL 8.4.4: adapter propio InnoDB, SQL mode/collation, TLS metadata y catálogo, DDL implicit commit, DML savepoints, native dump/restore y cleanup exacto. | Estado: POR_RECONCILIAR
- [ ] **RF-44.3** — MariaDB 11.4.5: adapter independiente, metadata y sintaxis propia, InnoDB, native mariadb-dump, rollback/restore y partial DDL; no asumir equivalencia con MySQL. | Estado: POR_RECONCILIAR
- [ ] **RF-44.4** — SQLite: runtime exacto registrado, read-only source, WAL/sidecar policy fail-closed, owned native files, FK/PRAGMA, table rebuild, transactions, checkpoint y native backup; límites reales y cancel entre statements. | Estado: POR_RECONCILIAR
- [ ] **RF-44.5** — Matriz por engine/version/platform/capability con scope, commands, fixture, CI/host evidence y unsupported; Linux trusted Docker para servers, no anunciar Windows Docker ni remote sin calificación independiente. | Estado: EN_CURSO (scripts acumulativos, calificación NOT_RUN)
- [ ] **RF-44.6** — E2E por cada motor: onboarding, analysis, plan approvals, rehearsal good/regressed, invariants, rollback/forward/restore, failure/cancel/cleanup, reports y CLI; preservar todos los escenarios PostgreSQL anteriores. | Estado: POR_RECONCILIAR
- [ ] **M6.G** — Salida: cuatro motores relacionales con contrato y pruebas independientes, CLI/UI parity, adapters honestos, i18n y onboarding completos. | Estado: POR_RECONCILIAR
- [ ] **RNF-01.1** — Probar source read-only y aislamiento end-to-end: ningún SQL mutante a origen; role, identity, network y cleanup fail-closed; test adversarial de resource swap. | Estado: POR_RECONCILIAR
- [ ] **RNF-02.1** — Local-first, no telemetría/red implícita; SecretStorage y redacción de todos los canales, pruebas canary y no PII/dumps. | Estado: POR_RECONCILIAR
- [ ] **RNF-03.1** — TypeScript strict, fronteras core/application/adapters/CLI/extension/UI según arquitectura real; prohibir IO/vscode/DB/shell en dominio, evitar duplicación, verificar dependencias. | Estado: POR_RECONCILIAR
- [ ] **RNF-04.1** — Aplicar límites verificables: por defecto 100 archivos, 5 MiB SQL, 60 s/statement, 300 s/run y un run/proyecto; override explícito acotado, bounded parser/outputs y cancel. | Estado: POR_RECONCILIAR
- [ ] **RNF-05.1** — Verificar 2 CPU/2 GiB RAM/2 GiB disco donde enforceable; documentar límites nativos SQLite y bloquear si política exige recurso no verificable. | Estado: POR_RECONCILIAR
- [ ] **RNF-06.1** — Reproducibilidad: engine/version/image digest, fixture seed/hash, adapter/config/plan/source hashes, orden y UTC; comparar solo scope equivalente. | Estado: POR_RECONCILIAR
- [ ] **RNF-07.1** — Calificar Windows/Linux/macOS por separado; VS Code mínimo y versión estable soportada, exact native runtime; WSL/SSH/Dev Containers solo si pruebas reales justifican soporte. | Estado: POR_RECONCILIAR
- [ ] **RNF-08.1** — Validación Nielsen y objetivo WCAG 2.2 AA: teclado, focus, labels, landmarks, screen reader humano, contraste, 200% zoom, 320px, reduced motion, temas e i18n; evidencia visual real y aprobación comparada con Vivativo. | Estado: POR_RECONCILIAR
- [ ] **RNF-09.1** — Benchmark reproducible: 500 migraciones o 5 MiB en <=5 s en hardware/fixture documentados, separando límites de runtime y análisis; medir tiempo y memoria, comparar baseline sin claims universales. | Estado: POR_RECONCILIAR
- [ ] **RNF-10.1** — Frozen install, format, typecheck, build, tests, cobertura branches core >=80% y sin regresión no justificada, todos los casos críticos ejecutados. No reducir thresholds ni esconder skips/fails. | Estado: POR_RECONCILIAR
- [ ] **RNF-11.1** — Persistencia bounded y atomic, schema migrations, corruption recovery y security races; comprobar no pérdida de originales ni borrado de evidencia crítica. | Estado: POR_RECONCILIAR
- [ ] **RNF-12.1** — Supply chain: lockfile, acciones pinned, imagen digest, least privilege, SBOM, checksums, provenance exacta, artifact reuse y revisión de dependencias. | Estado: POR_RECONCILIAR
- [ ] **M7.01** — Auditar parser/transport/CSP/SecretStorage/FS/Docker: SSRF, IPv4/IPv6, rebinding, TLS, privilege, host paths, symlink/TOCTOU, SQL injection, XSS y replay; convertir fallas en correcciones y tests, no informe aislado. | Estado: POR_RECONCILIAR
- [ ] **M7.02** — Verificar recuperación tras kill/reload, resource exhaustion, race de workspace, cancellation, permisos y corrupción; errores localizados y pasos manuales seguros. | Estado: POR_RECONCILIAR
- [ ] **M7.03** — Ejecutar UI/CLI normal con VSIX exacto en hosts elegibles, pruebas de instalación limpia, update/compatibilidad, desinstalación sin borrar datos ajenos y verificación de inventario antes/después. | Estado: POR_RECONCILIAR
- [ ] **M7.04** — Confirmar documentación, README y screenshots EN/ES/PT: contenido real, links absolutos/públicos donde registry exige, extensión de imagen coincide con magic bytes, bytes remotos iguales, sin GIF retro. | Estado: POR_RECONCILIAR
- [ ] **M7.05** — Resolver gates pendientes de aceptación humana, operador Docker y plataforma; registrar quién/fecha/entorno y pruebas. Si un gate depende del owner, solicitar acción puntual únicamente cuando no se pueda ejecutar legítimamente. | Estado: POR_RECONCILIAR
- [ ] **M7.G** — Salida: candidato exacto calificado por matriz, sin fallas críticas abiertas; cada límite y unsupported visible. No equivaler test interno con certificación externa. | Estado: POR_RECONCILIAR
- [ ] **M8.01** — Revisar RF-01–44, RNF-01–12 y gates M0–M7; cerrar cada criterio de alcance estable con evidencia actual o compatible justificada. RF-45/46 incorporados a 1.0.0 por mandato posterior del owner. | Estado: POR_RECONCILIAR
- [ ] **M8.02** — Preparar versión SemVer autorizada, changelog EN/ES/PT cuando corresponda, manifest/publisher/engine/icon, instrucciones y release acceptance; no bajar versión ni republicar sin autorización. | Estado: POR_RECONCILIAR
- [ ] **M8.03** — Ejecutar comandos existentes de package/candidate, inspect, installed y release con argumentos/versions del repo; construir VSIX una sola vez, inventario, SHA-256, SBOM, qualification receipt y provenance verificable. | Estado: POR_RECONCILIAR
- [ ] **M8.04** — Verificar PR exact-head y tree integrado, cuatro checks verdes, sin conflictos, ruleset activo, review threads resueltos; AutoMerge solo autorizado y por protección, jamás bypass. No merge de paquete funcional incompleto. | Estado: POR_RECONCILIAR
- [ ] **M8.05** — Merge de nueva versión autorizada a main dispara publicación automática de mismo VSIX en GitHub Releases, Marketplace y Open VSX. Tag/dispatch solo recovery autorizado, no rebuild, overwrite ni downgrade; OIDC/secret config externa verificable. | Estado: POR_RECONCILIAR
- [ ] **M8.06** — Validar tag→commit/tree, seis assets release, firmas/checksums y versión descargable en tres destinos; comprobar README renderizado e instalación de artifact real. Partial publish se registra y repara por destino sin reemplazar bytes. | Estado: POR_RECONCILIAR
- [ ] **M8.07** — Registrar release dossier, PR, checks, registry receipts, limitaciones, rollback/recovery permitido y decisión del owner. Mantener docs/CONTINUITY_STATE actualizado. | Estado: POR_RECONCILIAR
- [ ] **M8.G** — Salida: PRODUCTION_GO=YES únicamente si todos los gates de alcance estable y aceptación son verificables y el owner aprobó. Significa producto apto para su alcance declarado, no garantía de seguridad de bases productivas. | Estado: POR_RECONCILIAR
- [ ] **RF-45.1** — ADR/RFC de alcance, versiones soportadas, licencia de imagen, driver, TLS, metadata catalog y política de sandbox; fixture y capacidades independientes. | Estado: POR_RECONCILIAR
- [ ] **RF-45.2** — Parser T-SQL/batches GO, identifiers, tipos, constraints/indexes, transacciones/DDL, dependencias y ledger; unknown fail-closed, sin ejecución de procedimientos arbitrarios. | Estado: EN_CURSO (batches GO, proyección tipada acotada y catálogo con dependencias; ledger y semántica completa pendientes)
- [ ] **RF-45.3** — Own-only runtime con roles mínimos, identity/approval/journal, fixtures, invariants, rollback/forward/independent backup restore, cancellation/cleanup y evidencia por statement. | Estado: EN_CURSO (runtime sintético, journal, cleanup, backup/restore nativos; matriz NOT_RUN)
- [ ] **RF-45.4** — Integrar registry, CLI y nueve vistas con onboarding/i18n; matrix real de SQL Server y regresiones de cuatro motores existentes. Publicar solo capacidades verificadas. | Estado: EN_CURSO (registry, onboarding, CLI/UI tres idiomas candidatos; VSIX E2E pendiente)
- [ ] **RF-46.1** — RFC separado para colecciones, validators, indexes, document schema y transformaciones; no simular SQL ni asumir equivalencia relacional. | Estado: EN_CURSO (modelo sintético independiente standalone; RFC integral pendiente)
- [ ] **RF-46.2** — Captura metadata-only con credencial mínima, normalización de documentos/validators, drift, index/dependency policy y cambios tipados; no ejecutar JavaScript/arbitrary scripts. | Estado: EN_CURSO (captura nativa read-only candidata, drift y análisis documental; validación TLS real, política de cambios y dependencias pendientes)
- [ ] **RF-46.3** — Own-only disposable MongoDB con versión/digest, approvals, synthetic documents, invariants, transactions según topology, recovery/backup restore independiente y safe cleanup. | Estado: EN_CURSO (runtime sintético, journal, cleanup, backup/restore nativos; matriz NOT_RUN)
- [ ] **RF-46.4** — UI/CLI/evidence/i18n y matriz real MongoDB con good/regressed, cancel/partial effects; preservar adapters relacionales, no afirmar ACID global ni recovery no probada. | Estado: EN_CURSO (CLI/UI y runners reales escritos; E2E y matriz NOT_RUN)
- [ ] **M9.G** — Salida: ambos motores completos y calificados en la única entrega 1.0.0; conservar regresiones. | Estado: POR_RECONCILIAR

- [ ] **RF-47** — Portfolio multimotor, políticas y evolución por proyecto. | Estado: EN_CURSO
- [ ] **RF-48** — Comparación por entorno, regresiones, impacto y remediación revisable. | Estado: EN_CURSO
- [ ] **RF-49** — Gates organizacionales, API y exportación consolidada. | Estado: EN_CURSO
- [ ] **RF-50** — MCP local y Harness ArmoTuSitio IDE. | Estado: EN_CURSO (servidor stdio, configuración opt-in, tests de proceso; host real NOT_RUN)
- [ ] **M10.G** — Implementación integral y calificación independiente. | Estado: PENDIENTE

## Registro de evidencia

| ID  | Estado          | UTC | SHA | PR  | Comando / prueba | Entorno y versión | Resultado / evidencia | Limitación / acción |
| --- | --------------- | --- | --- | --- | ---------------- | ----------------- | --------------------- | ------------------- |
| —   | POR_RECONCILIAR | —   | —   | —   | —                | —                 | —                     | —                   |

## Resumen de cierre

- Hitos M0–M10: recalcular desde sus criterios; no contar archivos ni commits como avance.
- RF-01–44: alcance relacional estable; RF-45–46: expansión obligatoria M9; RF-47–50: alcance enterprise M10.
- RNF-01–12 y gates de release: independientes del porcentaje funcional.
- Paquete en curso / rama / HEAD / base / PR / siguiente criterio: completar en cada sesión.
- CODE_COMPLETE=NO hasta completar el alcance de código acordado y tests.
- QUALIFICATION_GO=NO hasta checks y evidencia exigidos.
- PRODUCTION_GO=NO hasta aceptación integral del alcance estable y autorización.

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

### M2 — comprobación aislada (2026-12-03 UTC)

- SHA de código `603b07edabe2f2c5b5c96502819aa55580e768f6`: subconsultas continúan unsupported y el backfill exige predicado simple exacto, sin eliminar tokens de expresiones anidadas. Se corrigió la expectativa del test correspondiente; suite del repositorio NOT_RUN.
- RF-14.1 / RF-14.2: comprobación local aislada con Node 22.16.0 y TypeScript 5.8.3, `tsc --strict --noUncheckedIndexedAccess --target ES2022 --module commonjs` y `node:test`: 3 PASS, 0 FAIL (ciclos superpuestos, self-loop/componente desconectado, cadena de 10.000 nodos). Blob exacto `dependency-cycles.ts`: `3f948e1bec0c38f3540e4b3ef6776c298527a4ec`, verificado con git hash-object. No acredita integración, cobertura ni M2.G.
- Ledger aislado: NOT_RUN, copia local no coincidió con SHA del blob informado por conector. Checkout completo sigue bloqueado por DNS; pnpm y matriz completa NOT_RUN. No se reducen gates, no se marca PASS integral. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

## M2 / 0.2.0 — checkpoint acumulativo 2026-12-03 UTC

Rama: `feat/m2-static-intelligence-020`; base: `1af4281700248e355ea7f2fc7a19fc668903273e`; SHA de código: `f1fdbd1068afe41f7a1007eaba7370f0581f68b8`. No PR abierto.

- RF-07/08/09/10/11: guía de revisión estática/precondiciones por regla, localizada EN/es-AR/pt-BR; comparación explícita de dominios enteros, precisión/escala y longitud; afinidad SQLite y conversiones no demostrables permanecen desconocidas. PostgreSQL: referencias a objetos con spans, restricciones acotadas, deferrability, REINDEX. Riesgos de reconstrucción y restricciones por dialecto; no constituyen prueba de datos, bloqueo o duración.
- RF-12/13: diff PostgreSQL y relacional distingue certeza y transición de tipo, conserva compatibilidad con snapshots sin metadata de dominio y revalida archivos; revisión de ledger revalida bytes. No se afirma eliminación en ausencia parcial.
- RF-14: dependencias de migraciones con grupos de ciclos exactos, orden dependencias-primero solo si no hay ciclos ni referencias sin resolver; incluye archivos sin aristas, excluye referencias dentro del mismo archivo de los ciclos entre archivos. Las referencias preservan spelling exacto y no presuponen equivalencia de quoting.
- RF-15: política strict/regression-only, baseline vinculado a scope/config y ruleVersion, identificadores de finding con archivo/ordinal/hash/span/rationale; excepciones ambiguas, vencidas y críticas no habilitan ejecución. Nuevo CLI engine-static-gate e integración engine-project/engine-policy en Control Center.

Evidencia acotada: Node 22.16.0, TypeScript 5.8.3, compilación aislada strict/noUncheckedIndexedAccess de los blobs exactos type-transition.ts (b5d8ef92b2726c312ab6663099e483de792e849d), static-policy-gate.ts (01de5c4e0840b6223d24dcf9856cf1142fbd10e7), risk-guidance.ts (4a4dc397ce4f51c3d093bae0c1ee7d44aa263622), con funciones/tipos de dependencia extraídos. node:test aislado: inicialmente 8 PASS/1 FAIL; se corrigió expectativa BIGINT UNSIGNED → BIGINT a mixed (pierde valores superiores, gana negativos), 9 PASS/0 FAIL. La expectativa quedó corregida también en el test versionado. No equivale a ejecutar tests del repositorio ni acredita M2.G. Tests de integración y ciclos de migraciones incorporados, NOT_RUN.

Bloqueantes: Git checkout sin resolución DNS; pnpm no disponible (registry EAI_AGAIN). Planes externos F: inaccesibles, se utilizaron los versionados. Pendientes: cierre por criterio RF-07–15, fixtures de validación por motor (constraints/locks/partial commit), completar y comprobar UX de drift/severidad/navegación, ledger por framework, ejecución de suite/formato/typecheck/coverage/benchmark, CI de SHA exacto y validaciones host aplicables. No reducir gates. Manifest 0.1.1 preservado para evitar publicar sin autorización; sin PR parcial, AutoMerge ni release. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

### M2 — endurecimiento adicional de RF-11 y RF-15

Sobre `78e420728e5928d98595787db01fda84ad7b955e`: UPDATE/DELETE con varios targets o JOIN/USING/FROM ambiguos no se clasifican como filtrado seguro; riesgo alto de selectividad para UPDATE filtrado. Review y gate de engine-project usan el mismo instante actual para las excepciones, rechazan asOf futuro y no aceptan expiradas aunque la revisión histórica las hubiera considerado activas. Regresiones añadidas (NOT_RUN). No se certifica aceptación integral, ni release. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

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

#### Trazabilidad de implementación M2 (candidato, no aceptación)

| ID           | Módulos y evidencia de pruebas                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-07.1–07.2 | risk-rules, relational-risk, risk-descriptors, risk-guidance; tests de operaciones destructivas, comentarios, strings y clasificación conservadora                              |
| RF-08.1–08.2 | type-transition, catalog, relational-catalog, schema-diff; tests de dominios, escalas, nulos y harnesses nativos                                                                |
| RF-09.1–09.2 | postgres-grammar, risk-rules, relational-risk, dependencies; constraints compuestas, FK, nulos y fixtures de motores                                                            |
| RF-10.1–10.2 | risk-rules, relational-risk, catalog-capture, workspace journals; índice inválido, commits parciales y contención SQLite                                                        |
| RF-11.1–11.2 | postgres-grammar, relational-lexical, risk-guidance; DML, backfill, predicados ambiguos y pruebas negativas                                                                     |
| RF-12.1–12.3 | schema-diff, relational-catalog, postgres-drift-projection, static-review-evidence, product-result, result-export; m2-drift-source, m2-postgres-capture-drift, m2-result-facets |
| RF-13.1–13.2 | ledger, framework-ledger, native-framework, native-ledger-state, liquibase-ledger, engine-framework; m2-native-engine-ledger, m2-integrated-framework-matrix                    |
| RF-14.1–14.2 | dependencies, dependency-cycles, framework-dependency-review, sql-dependencies, dependency-view; m2-integrated-framework y pruebas de grafo/orden/ciclo                         |
| RF-15.1–15.2 | risk-descriptors, waiver-contract, static-policy-gate, static-review-policy; m2-static-gate-cli, static-policy-gate, waiver tests                                               |
| M2.G         | engine-project, engine-framework, static-review-evidence, CLI y Control Center; m2-integrated-review, m2-integrated-framework-matrix, installed host smoke                      |

Estado IMPLEMENTADO para el alcance acotado de código y pruebas, no PASS de aceptación. No declarar M2_CODE_COMPLETE o PRODUCTION_GO acreditados por la mera presencia del candidato. Gate de publicación bloqueado por acceptance.status=pending. No PR parcial.


## Registro M3 — 2026-12-03 UTC

RF-17.1/17.3, RF-18.1–18.3, RF-19.1–19.2, RF-20.1–20.3, RF-21.1–21.2, RF-22.1–22.3 y RF-23.1–23.3 | EN_CURSO | 37da7d1d1497ff6bbbc44d20ecb172a822298268 | sin PR | tests/m3-*.test.mjs | cuatro engines, Windows/Linux: NOT_RUN | sin PASS ni artefacto calificado. Ver [checkpoint](../CONTINUITY_STATE.md) y [contratos M3](../M3_ISOLATED_REHEARSAL.md). RF-16 y M3.G permanecen sin cierre.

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


## Ampliación owner M6–M10 (2026-12-04)

M9 RF-45/46 obligatorio en 1.0.0. M10 aprobado posteriormente: Enterprise Database Intelligence & Automation; RF-47–50. Ninguna casilla acreditada por este cambio.


### Checkpoint acumulativo M6–M10

Código: `acdd6e912fabc524892b7a0d6748b22196821065`. Ver [continuidad](../CONTINUITY_STATE.md) para pendientes exactos. Ninguna casilla nueva aprobada. NOT_RUN; aceptación pendiente.


Checkpoint adicional: código funcional candidato documentado en CONTINUITY_STATE; ningún criterio nuevo acreditado hasta revisión y ejecución exactas.

## Incremento candidato 1.0.0 — 2026-12-04

Referencia de código: `d475229901f818f7227346eb4cadf93ace10b692`. Descubrimiento nativo y revisión de fases, Liquibase XML/YAML restringido, ledger Flyway repetibles, seis runners de contrato escritos, grupos transaccionales y ledger SQL Server, lock de restore y journal vinculado a plan. Estado EN_CURSO; pruebas NOT_RUN. No marcar casillas PASS ni sustituir evidencia histórica. Ver CONTINUITY_STATE.


## Incremento 1.0.0 — implementación acumulativa adicional

Código `894dfd9e83be773b1358c441f929f9a3f44ed5f4` (antes de este registro). RF-41/42: revisión de fases siete frameworks, contratos nativos y CI offline/owned opt-in. RF-45/46: fixtures TLS reales escritos, dependencias T-SQL acotadas, invariantes MongoDB ampliadas. RF-47–50: preparación de políticas, gate enterprise y runner Harness. RNF/M7–M8: calificación instalada ampliada y escenario de actualización con VSIX 0.5.0 exacto. Estado EN_CURSO / pruebas NOT_RUN. Criterios pendientes y límites en [CONTINUITY_STATE](../CONTINUITY_STATE.md); ninguna casilla PASS nueva.


## Continuidad acumulativa M6–M10 — 2026-12-04 ART

Código hasta `a913d53fb11389af8c74a177fc558d2499302907` en `feat/m6-m8-integral-product-delivery` (sin PR ni release intermedios). Incrementos:

- `d5515b4`: RF-46.3/46.4, RF-25.2: verificación nativa MongoDB de pares sintéticos ID/importe, tipos escalares BSON, variante negativa same-total, proyección CLI/UI y journal. La igualdad de suma/conteo no implica integridad.
- `5e17bd2`: RF-45.3/45.4, RF-25.2: caso same-total equivalente en SQL Server, consulta de pares exactos, verificación de tipo/nulabilidad e índice real; ambos runtimes bloquean up cuando setup presenta una aserción FAIL, y el revisor de journal rechaza un avance posterior a ese fallo.
- `32e830d`: RF-46.3, RNF-01/06: observaciones MongoDB estrictas, números sin coerción de null/strings, cursor completo, índice primario y secundario esperados, validadores sin restricciones adicionales no reconocidas.
- `8c1b12c`: RF-47–49, cobertura estricta de historial y comparaciones de entornos, violaciones explícitas, veredictos por comparación y recuento coherente en el gate, sin autoridad de release.
- `a913d53`: RF-41.1–41.4, vínculo de versión Flyway undo/up y orden nativo para Flyway, Prisma, go-migrate y goose; regresiones positivas/negativas escritas.

Pruebas nuevas y ampliadas en tests/m9-mongo-plan.test.mjs, tests/m9-mongo-observation.test.mjs, tests/m9-sqlserver-plan.test.mjs, tests/m10-enterprise.test.mjs, tests/m10-policy.test.mjs y tests/m6-framework-phases.test.mjs. Los dos runners reales M9 incluyen el escenario same-total, que exige detectar dos pares alterados aun con suma correcta; down no repara una pérdida de datos no contemplada por su plan. No se ejecutaron en este entorno. Los cambios en checks y hashes de plan M9 requieren regenerar planes y evidencias de candidatos previos; no se altera evidencia histórica.

Estado: EN_CURSO, CODE_COMPLETE=NO, LOCAL_VALIDATION=NOT_RUN, QUALIFICATION_GO=NO, PRODUCTION_GO=NO, PR_CREATED=NO, PUBLICATION_AUTHORIZED=NO. Los planes externos F: son inaccesibles; se conservaron copias versionadas. DNS bloquea checkout directo; implementación mediante GitHub sin transferir PASS previos. Pendiente: topologías MongoDB adicionales, semántica avanzada de ambos motores, paridad restante de frameworks y UX, hardening RNF y gates M8; no abrir PR hasta cierre funcional real.



## Continuidad M6–M10 — 2026-12-04 ART

Código hasta `70b4bdf71524daf8df70a7b8faf97851022c838f` sobre `feat/m6-m8-integral-product-delivery`. Mandato owner: una única entrega funcional 1.0.0; validación local a cargo del owner después de cierre de código. Sin PR/release intermedio.

- `39088b2`, `dc901f8`: RF-46.3/46.4, RNF-01/06 — MongoDB replica set de un nodo aislado en el mismo contenedor network-none, keyfile efímero, inicialización y verificación de primary, probes transaccionales DML abort/commit, plan/hash, approvals, journal, recovery y restore independiente vinculados a topología; onboarding y proyección EN/es-AR/pt-BR. Runner real candidato ampliado; no se afirma ACID global, failover ni sharding.
- `cfb9dd0`: RF-46.2 — comparación de proyecciones de documento/validator/index, cambios de tipo/requeridos, debilitamiento de validación, TTL, unique y dependencias de índice; hashes/redacción, cobertura parcial y ausencia desconocida. CLI y Control Center comparten el contrato, sin mutaciones.
- `e26e07b`: RF-41 — Liquibase JSON/XML/YAML con rutas locales relativas al changelog y cuatro dialectos, CLI/UI; Goose native Up/Down revisado por lexer del motor, sin aceptar delimitadores ni scripts ambiguos.
- `70b4bdf`: RF-45.2 — SQL Server usa los mismos siete contratos de ledger nativo (Flyway, Liquibase, Prisma, TypeORM, Alembic, go-migrate y Goose); no interpreta checksum nativo como SHA de bytes. Nuevas pruebas de matriz y proyección UI.
- RFC independientes: [SQL Server](../M9_SQLSERVER_RFC.md) y [MongoDB](../M9_MONGODB_RFC.md), decisiones de diseño y límites, no evidencia de calificación.

Las verificaciones de formato, compilación, tests, runtime, CLI/host, coverage, benchmark, upgrade/VSIX y contratos externos de estos SHAs permanecen NOT_RUN. Checkout directo continúa sin resolver github.com; los commits se publicaron mediante GitHub. No solicitar validaciones intermedias al owner. No transferir PASS anteriores. Los hashes de plan MongoDB cambiaron por la nueva topología explícita; evidencias antiguas siguen históricas. Pendientes: reconciliar toda la semántica de T-SQL/contratos tipados y cobertura restante, paridad UX/CLI y hardening RNF del candidato; cierre de código por RF y posterior calificación real. El alcance no se reduce para marcar cierre.

`CODE_COMPLETE=NO`; `LOCAL_VALIDATION=NOT_RUN`; `QUALIFICATION_GO=NO`; `PRODUCTION_GO=NO`; `PR_CREATED=NO`; `PUBLICATION_AUTHORIZED=NO`.



## Continuidad acumulativa 1.0.0 — RF-41–50 (2026-12-04)

Código hasta `bdbf8756477190589ebcdc18897d58cb4ad2ef11`, rama `feat/m6-m8-integral-product-delivery`. Sin PR intermedio.

- RF-41/43: descubrimiento Flyway U por versión normalizada; selección de fases schemaVersion 2 con SHA-256 de los exports físicos, publicación create-only y onboarding EN/es-AR/pt-BR; Goose habilitado en los cuatro dialectos del adapter. Repeatables conservan revisión de discovery/ledger independiente; no se genera selección de fases que los omita.
- RF-45.2: proyección T-SQL de índices, constraints y FK compuestas, acciones referenciales y ubicación exacta del statement; navegación en host, sin ejecución de SQL arbitrario.
- RF-45.3/46.3: causas de terminación M9 cerradas y localizadas, validación de cleanup/terminal, comprobaciones Mongo de tipo escalar, identificación consistente de índices entre metadata y análisis documental. SQL Server compara también capturas nativas.
- RF-47–50: findings Mongo incorporados al portfolio con binding de motor, scope e identidades; ausencia parcial no resuelve hallazgos. UI muestra gate, historial, impacto y remediaciones; export Markdown; MCP local expone revisión y gate, y configuración explícita del Harness.
- M8.02–05: gate de aceptación 1.0.0 exige evidencias del owner Windows/WSL/contratos con SHA, aceptación humana/operador/visual y SHA del VSIX 0.5.0. Quality comprueba upgrade del VSIX previo exacto y publish requiere ambos recibos de upgrade; se conservan los cuatro checks obligatorios. acceptance permanece pending, sin fabricar resultados.

Regresiones escritas; formato, compilación, tests, cobertura, host, matriz real, compatibilidad externa y publicación NOT_RUN para este SHA. Checkout directo bloqueado por DNS; conector GitHub permite desarrollo. No hay calificación de código completo: quedan pendientes de reconciliación integral los casos y contratos exigidos por M6–M10, particularmente pruebas adversariales/UX, paridad de todos los flujos y matriz/aceptación. No pedir validación parcial al owner. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO; PUBLICATION_AUTHORIZED=NO; PR_CREATED=NO.


### Incremento de implementación 1.0.0

RF-41/43: proveedor Prisma vinculado a migration_lock.toml cuando existe, rechazo de incompatibilidad y navegación a las fases descubiertas mediante slots privados del host. RF-45.2: tipos y constraints inline T-SQL con gramática acotada, detección de declaraciones contradictorias, índices duplicados y separadores CR/CRLF/LF. RF-46.2: comparación conjunta de capturas MongoDB con catálogo y semántica documental vinculados, sin perder cambios de opciones; contrato reutilizado por Enterprise. RF-47–49: versiones de entorno incompatibles explícitas, historial agregado, límites de portfolio/salida y export JUnit fail-closed. Se preserva el alcance y los gates; nuevas pruebas escritas, ejecución NOT_RUN. Código previo a este commit: `4f1aec1886a51132389d397674eae899604fe34f`. No se certifica cierre integral ni se abre PR parcial.


### Implementación acumulativa 1.0.0 — código c0267ae

RF-41/43: fases Flyway repeatable incluidas sin inferir down, ledger nativo de reruns y selección vinculada; RF-45/46: historial M9 paginado y revisión de journal, riesgos de transición de validators e índices MongoDB, proyecciones de aprobación/entorno. RF-47/48: clasificación de regresiones por cobertura, dependencias desconocidas e impacto. M8: aceptación verifica hashes exactos de los siete consumidores y evidencia TLS M9. Se incorporan regresiones; validación local reservada al owner, NOT_RUN. No se altera el alcance de salida, no se certifica CODE_COMPLETE ni se solicita validación intermedia. Sin PR ni release parcial.

RF-48/RF-50: side-specific absence semantics and session-bound MCP root identity implemented with regression tests. Exact-head execution NOT_RUN; criteria and qualification gates unchanged.

RF-45.3/RF-46.3/RNF-01.1/RNF-02.1: pre-destination archive and origin binding validation, buffer wiping on rejection, exact journal enum validation and cancellable history/journal review implemented. Regression tests written; exact-head NOT_RUN.

RF-41/RF-43/RF-47/RNF-01.1/RNF-11.1: root-identity-bound approval for framework phases and enterprise portfolios, pre-publication input verification, CA rechecks and Linux directory sync. Regression tests written, exact-head NOT_RUN.

M8.01/M8.04/RNF-12.1: pre-merge exact reviewed-source ancestor/diff gate, strict v1 receipt shape and required prior four-engine/quality log markers. No acceptance or release authority granted. Regression tests added; exact-head NOT_RUN.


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

