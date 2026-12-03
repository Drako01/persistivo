# Static Intelligence M2 — 0.2.0

El contrato vigente se describe en las secciones de integración y candidato más recientes. Se conserva a continuación el punto de partida histórico.

## Historical PostgreSQL static intelligence candidate

Offline only. Grammar recognizes restricted single-action ALTER TABLE, simple CREATE/DROP INDEX and unfiltered scalar UPDATE/DELETE. No execution or server validation. Unknown SQL remains unsupported; expressions, arbitrary predicates, multi-action ALTER and complex index syntax remain outside the grammar. Static risk findings have rule version, qualitative severity, SHA-256 and source spans; no actual loss, timing or production downtime claim. Waivers bind exact rule/version/hash/span/expiry and cannot enable execution; critical destructive rules and unknown grammar cannot be waived.

Declared metadata comparison preserves identity and scope; missing partial metadata is unknown, not proof of removal. FK graph resolves only declared validated primary/unique targets; residual nodes can be cycles or blocked dependents. Ledger accepts explicit ordered metadata, never reads or edits a live ledger. Matching metadata never proves actual database state.

CLI discovery and central panel expose aggregate static risk; UI details, live read-only catalog/ledger integration, complete parser and E2E remain pending. Commands: pnpm install --frozen-lockfile; pnpm typecheck; pnpm test. Candidate NOT RUN.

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

#### Contrato de revisión integrada offline v2

El fichero de proyecto acepta schemaVersion 2 exclusivamente en el análisis. El campo opcional policy (null o nombre JSON local) selecciona la misma política en UI y CLI; no puede coincidir con archivos de evidencia ni configuración. Un argumento CLI distinto de la política configurada se rechaza.

```json
{
  "schemaVersion": 2,
  "engine": "postgresql",
  "version": "16.16",
  "directory": "migrations",
  "mode": "offline",
  "evidence": {
    "ledger": "ledger.json",
    "before": "before.json",
    "after": "after.json"
  }
}
```

Los tres archivos son JSON locales, nombres distintos sin directorios. Ledger y snapshots relacionales tienen límite individual de 1 MiB; snapshots PostgreSQL admiten 5 MiB. Ledger de directorio: schemaVersion 1, family, version y entries de name/sha256. Snapshots PostgreSQL: version/scope/tables y sourceSha256 opcional declarado; otros motores: formato relacional v1 con family/version/scopeSha256/sourceSha256/objects/omissions. Se usan los bytes exactos, y se rechazan entradas cambiadas o incompatibles con el motor/versión declarado. Los fingerprints no autentican una base real.

Framework: manifest framework-sql-export v1 más schemaVersion 2, evidence y policy (null o nombre JSON local). Ledger: wrapper schemaVersion 1, engine, version, ledger (export/proyección nativa soportada). No se permite un segundo ledger como argumento. El manifest v1 conserva la interfaz anterior. Los comandos existentes engine-project, engine-policy y engine-framework muestran la revisión; engine-static-gate ROOT CONFIG [POLICY] y engine-framework-gate ROOT MANIFEST devuelven el gate. En modo integrado, código 1 ante política FAIL, 3 ante resultado INCONCLUSIVE y 4 ante insumo bloqueado; nunca autoriza ejecución SQL.

La política integrada admite wrapper v1/v2 sin excepciones; una excepción requiere wrapper v3 con mode, baseline, scopeSha256 (copiado del baseline.scopeSha256 emitido por el gate) y policy de waivers v1. Las reglas, hashes, spans, owner, reason, expiry y protección de hallazgos no exceptuables conservan sus controles. El scope vincula root y configuración; para frameworks incluye identidad de manifest, framework, perfil y selección de evidencia, no los hashes cambiantes del conjunto de migraciones. Los resultados distinguen policyVerdict y veredicto integrado. Los conteos de discrepancias agregan categorías, no número de eventos únicos. Los snapshots y ledger son declaraciones parciales: aun sin diferencias, release sigue INCONCLUSIVE y executable=false.

Control Center: selección de proyecto v2 offline, métricas y tablas redacted, filtros de drift, slots privados limitados de navegación a fuentes, traducciones EN/es-AR/pt-BR y exportación de la proyección. No se serializan rutas de snapshots ni se permite que el Webview suministre rutas arbitrarias. La configuración v2 no se acepta en el parser de runtime.

### M2 — continuation after 791e679 (2026-12-03)

Code head `335791f1d64cbb2cddfb207cf40824c5f94d484e`: PostgreSQL capture v2 and drift integration (`cd9ebbb`), seven-framework/four-engine matrix (`83434fc`), additional PostgreSQL metadata (`81985a6`), integrated before/after catalog graphs and fields (`7262057`), manual alternatives in three locales (`3e6514c`), installed VSIX integrated fixture (`335791f`). README in English, Spanish and Portuguese and unreleased changelog updated. Prior screenshot evidence is identified as historical.

PostgreSQL source fingerprint binds the exact approved TLS profile (host, pinned IP, port, database, role, schema and CA digest), not a certified server identity. External capture v2 is declared/unverified; imported v1 remains supported. Capture snapshots allow up to 5 MiB; ledger and other integrated snapshots retain 1 MiB. Captures preserve omission counts in the comparison contract. Field-level drift and source links remain redacted in the panel. No new execution authority.

Tests implemented for integrated matrix, metadata changes, source binding, localized projection, alternative guidance and installed host. They are NOT_RUN for this revision. Direct checkout remains unavailable because of DNS. No historical PASS is promoted. Version remains 0.1.1; do not mark qualified or publish. Reconcile exact-head compile/format and remaining functional gaps before freezing release metadata. No PR or merge.

### M2 — candidato 0.2.0 y evidencia local (2026-12-03)

Commit validado por el owner: `44f12e5a6f1cfea7a18a3128758b211740179691`, versión entonces 0.1.1. Windows 989 PASS / 991 tests, 0 FAIL, 2 SKIP de plataforma; core 97.50% líneas, 92.09% ramas, 97.05% funciones; benchmark 355.76 ms mediana/361.58 ms máximo; 28/28 combinaciones estáticas. Linux/WSL: calidad, cobertura, benchmark, matriz real de cuatro motores y TLS PASS. Installed VSIX Linux PASS en 1.147.0 y 1.149.0; 281 archivos por host; SHA256 `eb7c9ed5bb2c34548e5095953bedeacbed870726022875d781de29554230eb92`. Fuente: logs de terminal suministrados por el owner. Ver [registro de aceptación](ACCEPTANCE_CHECKLIST.md) y continuidad para alcance y limitaciones. No trasladar estos PASS al nuevo SHA.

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
