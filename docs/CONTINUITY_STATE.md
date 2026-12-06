## 1.1.0 — servidor MCP con el kit — 2026-12-06 ART

Rama `feat/mcp-kit` desde main `08a978d`. Plan: `PLAN_MCP_PERSISTIVO_SATURIVO.md`, sección 4.

- `mcp/server.ts` y `mcp/main.ts`, empaquetados por `tools/build-mcp.mjs` en `dist/mcp.mjs`, con `dist/mcp-tools.json` y `dist/mcp-licenses.txt`. Fuera de `packages/`, así las etapas Docker de la calificación no se repiten.
- Herramientas: `persistivo_analyze_migrations` (nueva, usa `analyzeEngineDirectory`), `persistivo_enterprise_review` y `persistivo_enterprise_gate` (las de `enterpriseTools`). Las tres de solo lectura y sin red.
- El inventario de compilación exige los tres archivos en el candidato; `inspect-vsix` los acepta solo con su nombre exacto, para que la 1.0.1 publicada siga pasando la inspección. La prueba instalada llama al servidor instalado por stdio.
- El servidor viejo `mcp-stdio` no cambia. Pendiente para otra entrega: informa la versión `"1.0.0"` fija.
- Calificación local sobre `6c0c2b4`, con 1.0.1 como VSIX anterior: Windows `V1_WINDOWS_IMPLEMENTED_SCOPE=PASS`, WSL `V1_WSL_IMPLEMENTED_SCOPE=PASS` (el primer intento dio INCONCLUSIVE en el ensayo M4 de MySQL y MariaDB por la carga de la máquina; el reintento por etapas pasó sin cambios de código) y contratos `V1_NATIVE_CONTRACTS=PASS`. `release/acceptance.json`: 1.1.0 `qualified`.

## Calificación local 1.0.1 sobre `260a9e1` — 2026-12-05 ART

1.0.0 publicada en GitHub Releases, Marketplace y Open VSX (PR #40, `a36efd0`). Los bytes de los tres destinos coinciden con sha256 `8a1daa99…cbda`. Los jobs de verificación de registros fallaron por defectos del verificador, no del artefacto: Marketplace sirve gzip y Open VSX redirige a `openvsx.eclipsecontent.org`. Ambos se corrigen en 1.0.1.

1.0.1 en `feat/v1.0.1-fast-validation`. La validación se reanuda por etapa y es selectiva por cambios (`tools/validation/stage-evidence.mjs`).

- Primer intento WSL sobre `1b455d8`, con los cinco motores reales en paralelo: MySQL y MariaDB agotaron el presupuesto de 180 s del rehearsal (INCONCLUSIVE), y SQL Server no llegó a readiness. El producto falla cerrado y se mantiene. `260a9e1` separa la tanda relacional de la M9 y baja la concurrencia por defecto a 3.
- Sobre `260a9e1`:
  - Windows: `V1_WINDOWS_IMPLEMENTED_SCOPE=PASS`, con 1311 tests pass y 0 fail.
  - WSL: `V1_WSL_IMPLEMENTED_SCOPE=PASS`, exit 0. Reutilizó PostgreSQL, SQLite, TLS y MongoDB, y ejecutó solo MySQL, MariaDB y SQL Server.
  - Contratos: `V1_NATIVE_CONTRACTS=PASS`.
- Prior VSIX: el asset oficial v1.0.0, verificado contra `SHA256SUMS`.

## Validación integral 1.0.0 sobre `e3c2ff7` — 2026-12-05 ART

Logs completos, sin empalmes, sobre `e3c2ff7992a61e49dfa1d941c5c299b6a83d5e1f`:

- Windows: `V1_WINDOWS_IMPLEMENTED_SCOPE=PASS`, exit 0.
- WSL: `V1_WSL_IMPLEMENTED_SCOPE=PASS`, exit 0, etapas 00–19. Requirió dos correcciones de entorno, sin cambios de código:
  - `mysql` resolvía al cliente MariaDB 11.8, que rechaza las opciones TLS de MySQL. Se instaló `mysql` 8.4.13 en `/usr/local/bin` (root, 0755).
  - Faltaban `PERSISTIVO_PRIOR_VSIX` y `PERSISTIVO_PRIOR_SHA256`. Se usó el asset oficial v0.5.0, sha256 `5abda4f4…333be`, verificado contra `SHA256SUMS`.
- Contratos: `V1_NATIVE_CONTRACTS=PASS`, exit 0. Los consumidores necesitaron dependencias instaladas y el `dist` de vinculivo compilado. probato-pr usa pnpm 12.4.2, que corepack de Node 22.16 no ejecuta, así que se instaló con `bin/pnpm.mjs` de esa versión exacta.

`prepare-v1-acceptance` rechazó el log WSL: `cat /etc/os-release` emite `VERSION="26.04 …"`, que choca con la unicidad de `VERSION=1.0.0`. El inspector es correcto y no se relaja. El runner ahora emite el banner con prefijo `OS_RELEASE_`, con un test de regresión. Sobre una copia de diagnóstico sin esa línea (no es evidencia), los tres logs pasan todas las demás condiciones. El fix cambia el SHA, así que Windows y WSL se repiten íntegros sobre el commit nuevo.

Decisión del owner: después de 1.0.0, la v1.0.1 desde main implementa una validación reanudable por etapa y selectiva por cambios, con preflight de entorno inmediato y matrices Docker en paralelo, para Windows, WSL y contratos.

## Cierre de código 1.0.0 — M6–M10 — 2026-12-05 ART

Código hasta `fcb3b72ae5bf6f40c6e41af80841c791e01f9826` en `feat/m6-m8-integral-product-delivery`. Sin PR, merge ni release. Esta entrada separa el código completo de un producto calificado: la validación local integral del owner y la calificación siguen pendientes.

Correcciones de esta sesión, todas encontradas ejecutando el producto real:

- `a119028`: se restauró el typecheck estricto (literales, familia de motor, QuickPick y narrowing de clausura), se alinearon tres tests desactualizados y se normalizó el formato.
- `5a8136b`: la tabla de soporte de frameworks se reconcilió con la discovery nativa.
- `bbd6c24`: `mongosh --file` rechaza el `await` de nivel superior. Los programas internos MongoDB (rehearsal y metadata) ahora corren dentro de una única función async.
- `7d2d253`: el binario oficial `sqlservr` trae la file capability `cap_net_bind_service=ep`. Con `cap-drop ALL` y `no-new-privileges` fallaba con exit 126. Ahora se concede solo `NET_BIND_SERVICE`, y las políticas de target y live verifican exactamente ese conjunto: CapBnd = 0x400, CapAmb = 0, y CapEff/CapPrm en 0 o 0x400.
- Validación integral WSL del owner sobre `8aea0e2`: etapas 00–17 PASS (calidad offline, Docker, matrices M3–M5, TLS MySQL/MariaDB y fixtures M9 MongoDB y SQL Server). Falló la etapa 17B (fuentes TLS M9) por tres defectos, corregidos en el commit siguiente:
  - El fixture `test-m9-source-real.mjs` enviaba `await` de nivel superior a `mongosh --file`. Ahora reutiliza `mongoshFileProgram`, y el probe de readiness informa la última causa en lugar de tragarla.
  - La captura MongoDB del producto pasaba el programa por `--file /dev/stdin`. Node entrega stdin como socket y mongosh no puede abrirlo (ENXIO). Ahora el programa, sin credencial, se escribe con modo 0600 en el directorio privado de la captura. La contraseña viaja por `PERSISTIVO_M9_SOURCE_PASSWORD`, igual que `SQLCMDPASSWORD`, y el script la elimina de su entorno al leerla.
  - El runner WSL tomaba `sqlcmd` de PATH, pero `mssql-tools18` no estaba instalado. Ahora la etapa 12 exige `mongosh` y `/opt/mssql-tools18/bin/sqlcmd` (ODBC 18) antes de las matrices largas, y 17B usa esas rutas.
  - `mssql-tools18` se instala con directorios 775. El guard del cliente M9 lo rechaza con razón (`M9_SOURCE_CLIENT_PATH`): exige binario y padres de root sin escritura de grupo/otros. No se relaja. El runner lo diagnostica en la etapa 12, y el operador endurece con `sudo chmod -R go-w /opt/mssql-tools18`.
  - SQL Server 2022 en Linux rechaza toda conexión TDS 8.0 estricta (error 17821; mssql-docker #878). Por decisión del owner (2026-12-05), la captura de fuentes acepta también SQL Server 2025 (17.0). El fixture TLS se califica contra `mcr.microsoft.com/mssql/server@sha256:05644dad1266ca3d445d1e8f6d2ebb9a6a03df9a39376e0f7b48917356dca9d9` (17.0.5065.9). El rehearsal sigue calificado solo en 2022. El runner WSL recibe ahora `MSSQL_SOURCE_VERSION MSSQL_SOURCE_DIGEST`.
  - El guard de mínimo privilegio rechazaba `VIEW SECURITY DEFINITION` y `VIEW PERFORMANCE DEFINITION`, permisos que 2022+ deriva de `VIEW DEFINITION` (observado en 2022 y en 2025). Se aceptan. Cualquier permiso de lectura de datos sigue fallando cerrado.
  - `M9_SQLSERVER_TLS_SOURCE_REAL=PASS` real en WSL contra 2025, incluidos los rechazos negativos (credencial incorrecta y `GRANT SELECT` extra). Suite Windows: 1309 tests, 1302 pass, 0 fail, 7 skip.
  - Resultado sobre el fix: `M9_MONGODB_TLS_SOURCE_REAL=PASS` real en WSL. SQL Server 17B: ver el ítem sobre 2025.
  - La aceptación exige logs Windows y WSL integrales sobre el SHA final. Esta evidencia parcial no la sustituye.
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

### RNF-04/06/10 / M8.03 — exact local qualification binding

The qualification process rechecks clean exact source identity after installed testing and after final artifact verification; oversized child output cannot qualify even on exit zero. Local Windows/WSL verification logs now retain the actual verified VSIX digest and source-bound JSON receipt. Acceptance rejects contradictory stage markers and missing/mismatched local VSIX evidence. Existing gates and owner approval remain mandatory. Installed smoke now exercises native discovery preview and actual create-only publication. Tests written; owner execution pending. No PR/release or code completion claim.

### RF-47–49 — historical policy observations

Organization policy now evaluates known critical/high counts throughout each contiguous version epoch, not only its most recent snapshot. Per-snapshot observations retain exact timestamps, drift, coverage and verdict; the gate exposes blocked observation totals while keeping epoch-level violations deduplicated. Markdown and Control Center show the historical observations and scoped impact contexts; JUnit and MCP inherit the same non-authorizing aggregate. Tests written; owner execution pending. No release authority.

### RF-45.2 / RF-46.2 — redacted index and dependency evolution

Mongo catalog comparisons expose individual index changes; missing collections remain unknown at index level, and absence under partial inventory is not deletion. Document comparisons retain both previous and current dependency observations, including unknown disappearance and changed declared-field status. SQL Server risk changes respect missing-side coverage and propagate possible dependency impact even when only risk metadata changed. CLI and localized Control Center share the same results; stale Prisma and approval errors have localized closed diagnostics. Tests written; owner execution pending. No execution or publication authority.

### RF-39/41/43 — manifest publication parity

Explicit SQL selection and local Liquibase changelogs share a create-only digest approval adapter across CLI and UI. The approval binds the workspace identity, exact selection/changelog bytes and SQL manifest; publication rechecks immediately before linking and refuses stale, cancelled, cross-workspace and duplicate publication. The old read-only CLI commands retain output compatibility. New preview/publish commands and adversarial tests are written; owner execution pending. No execution or release permission granted.

### RF-39/41/43 — framework onboarding and native discovery publication

Added one localized onboarding entry for the database wizard and all seven framework paths, reusing existing editor operations and source slots. Native discovery preview/publish is now a shared adapter with CLI parity, root identity, exact report/ledger/source digest consent and create-only publication. Regression coverage includes stale approval, no overwrite and localized routing. No execution authority or acceptance changes. Code written; owner execution pending.

### RF-41/43/45/46/50 — installed integration and native output integrity

The installed v1 smoke now exercises Prisma provider binding and mutation rejection, typed T-SQL data review with read dependencies and three-locale redacted rendering, and MCP malformed readiness rejection. Native SQL Server and MongoDB metadata transport now decodes bounded stdout bytes with fatal UTF-8 before normalization; duplicate MongoDB frames and malformed bytes are rejected. Regression tests written, execution NOT_RUN. No changes to release gates or authority. Prior implementation HEAD: `24b4faf37b29ea2c452aa43311e63100c26b213b`. CODE_COMPLETE=NO; owner validation pending; no PR or release.

### RF-45.2 — typed T-SQL data observation

Added bounded redacted projections for explicitly schema-qualified literal INSERT VALUES (including multiple rows), UPDATE assignments, DELETE and single-table SELECT, with cardinalities, scalar categories and restricted equality/IS NULL predicates. Complex expressions, joins, SELECT INTO, unknown schema, variables and ambiguous statements remain lexical/unknown; no imported SQL execution. Qualified SELECT dependencies now participate in impact and framework review. CLI and Control Center expose the typed observations; regressions include unsupported grammar, redaction, dependency and locale cases. Exact-head validation NOT_RUN; CODE_COMPLETE=NO. No change to runtime or release authority.

### RF-41/43 — Prisma provider binding

Prisma native discovery now emits phase selection schema 3, binding the exact migration_lock.toml SHA-256 or observed absence to the derived migration directory. Review and re-publication recheck provider and lock bytes; added, removed or modified locks invalidate the review. Legacy schema 1/2 selections remain readable without implying provider binding. The Control Center exposes the bound provider/digest/absence in three locales; regression covers CLI-shared review, changed bytes, wrong provider and formerly absent locks. No new execution authority. Tests written, exact-head NOT_RUN. CODE_COMPLETE=NO; no PR or release.

### RF-47–50 / M8 transport and policy hardening — 2026-12-05

MCP initialization is single-flight; malformed readiness notifications and unsupported pagination or ambiguous tool envelopes cannot open a ready session or invoke a tool. Enterprise chronology uses fixed-width UTC timestamps and the drift threshold is applied to every observed transition in a contiguous version epoch, not just the latest transition. Registry byte receipts reject contradictory Content-Length and non-identity Content-Encoding, even for a matching digest. Regression tests added to the existing suites. Exact-head execution NOT_RUN; no qualification, acceptance, PR or release authority is granted. CODE_COMPLETE=NO. Baseline `deb269f1a93e529aba6b752604215098bd342da7`.

## Continuidad M6–M10 — 2026-12-04 ART

Código hasta `70b4bdf71524daf8df70a7b8faf97851022c838f` sobre `feat/m6-m8-integral-product-delivery`. Mandato owner: una única entrega funcional 1.0.0; validación local a cargo del owner después de cierre de código. Sin PR/release intermedio.

- `39088b2`, `dc901f8`: RF-46.3/46.4, RNF-01/06 — MongoDB replica set de un nodo aislado en el mismo contenedor network-none, keyfile efímero, inicialización y verificación de primary, probes transaccionales DML abort/commit, plan/hash, approvals, journal, recovery y restore independiente vinculados a topología; onboarding y proyección EN/es-AR/pt-BR. Runner real candidato ampliado; no se afirma ACID global, failover ni sharding.
- `cfb9dd0`: RF-46.2 — comparación de proyecciones de documento/validator/index, cambios de tipo/requeridos, debilitamiento de validación, TTL, unique y dependencias de índice; hashes/redacción, cobertura parcial y ausencia desconocida. CLI y Control Center comparten el contrato, sin mutaciones.
- `e26e07b`: RF-41 — Liquibase JSON/XML/YAML con rutas locales relativas al changelog y cuatro dialectos, CLI/UI; Goose native Up/Down revisado por lexer del motor, sin aceptar delimitadores ni scripts ambiguos.
- `70b4bdf`: RF-45.2 — SQL Server usa los mismos siete contratos de ledger nativo (Flyway, Liquibase, Prisma, TypeORM, Alembic, go-migrate y Goose); no interpreta checksum nativo como SHA de bytes. Nuevas pruebas de matriz y proyección UI.
- RFC independientes: [SQL Server](M9_SQLSERVER_RFC.md) y [MongoDB](M9_MONGODB_RFC.md), decisiones de diseño y límites, no evidencia de calificación.

Las verificaciones de formato, compilación, tests, runtime, CLI/host, coverage, benchmark, upgrade/VSIX y contratos externos de estos SHAs permanecen NOT_RUN. Checkout directo continúa sin resolver github.com; los commits se publicaron mediante GitHub. No solicitar validaciones intermedias al owner. No transferir PASS anteriores. Los hashes de plan MongoDB cambiaron por la nueva topología explícita; evidencias antiguas siguen históricas. Pendientes: reconciliar toda la semántica de T-SQL/contratos tipados y cobertura restante, paridad UX/CLI y hardening RNF del candidato; cierre de código por RF y posterior calificación real. El alcance no se reduce para marcar cierre.

`CODE_COMPLETE=NO`; `LOCAL_VALIDATION=NOT_RUN`; `QUALIFICATION_GO=NO`; `PRODUCTION_GO=NO`; `PR_CREATED=NO`; `PUBLICATION_AUTHORIZED=NO`.

## Continuidad acumulativa M6–M10 — 2026-12-04 ART

Código hasta `a913d53fb11389af8c74a177fc558d2499302907` en `feat/m6-m8-integral-product-delivery` (sin PR ni release intermedios). Incrementos:

- `d5515b4`: RF-46.3/46.4, RF-25.2: verificación nativa MongoDB de pares sintéticos ID/importe, tipos escalares BSON, variante negativa same-total, proyección CLI/UI y journal. La igualdad de suma/conteo no implica integridad.
- `5e17bd2`: RF-45.3/45.4, RF-25.2: caso same-total equivalente en SQL Server, consulta de pares exactos, verificación de tipo/nulabilidad e índice real; ambos runtimes bloquean up cuando setup presenta una aserción FAIL, y el revisor de journal rechaza un avance posterior a ese fallo.
- `32e830d`: RF-46.3, RNF-01/06: observaciones MongoDB estrictas, números sin coerción de null/strings, cursor completo, índice primario y secundario esperados, validadores sin restricciones adicionales no reconocidas.
- `8c1b12c`: RF-47–49, cobertura estricta de historial y comparaciones de entornos, violaciones explícitas, veredictos por comparación y recuento coherente en el gate, sin autoridad de release.
- `a913d53`: RF-41.1–41.4, vínculo de versión Flyway undo/up y orden nativo para Flyway, Prisma, go-migrate y goose; regresiones positivas/negativas escritas.

Pruebas nuevas y ampliadas en tests/m9-mongo-plan.test.mjs, tests/m9-mongo-observation.test.mjs, tests/m9-sqlserver-plan.test.mjs, tests/m10-enterprise.test.mjs, tests/m10-policy.test.mjs y tests/m6-framework-phases.test.mjs. Los dos runners reales M9 incluyen el escenario same-total, que exige detectar dos pares alterados aun con suma correcta; down no repara una pérdida de datos no contemplada por su plan. No se ejecutaron en este entorno. Los cambios en checks y hashes de plan M9 requieren regenerar planes y evidencias de candidatos previos; no se altera evidencia histórica.

Estado: EN_CURSO, CODE_COMPLETE=NO, LOCAL_VALIDATION=NOT_RUN, QUALIFICATION_GO=NO, PRODUCTION_GO=NO, PR_CREATED=NO, PUBLICATION_AUTHORIZED=NO. Los planes externos F: son inaccesibles; se conservaron copias versionadas. DNS bloquea checkout directo; implementación mediante GitHub sin transferir PASS previos. Pendiente: topologías MongoDB adicionales, semántica avanzada de ambos motores, paridad restante de frameworks y UX, hardening RNF y gates M8; no abrir PR hasta cierre funcional real.

## M6–M10 — incremento acumulativo 1.0.0 (2026-12-04 ART)

Mandato del owner: continuar escritura de código sin depender de calificación local del asistente. La verificación se reserva al owner al cierre. Rama `feat/m6-m8-integral-product-delivery`, código anterior a este registro `894dfd9e83be773b1358c441f929f9a3f44ed5f4`. No se abrió PR ni se publicó release.

- M6: revisión de fases explícitas para siete frameworks, riesgo/ledger/grafo y fuentes verificadas; compatibilidad adicional con declaración XSD estándar de Liquibase sin resolver URLs y orden flexible YAML; revalidación de intercambio scoped. Integración de los seis contratos nativos y wrapper CI offline fail-closed; ejemplos opt-in sin modificar rulesets.
- M7/M8: VSIX instalado exige recibos de seis perfiles, fases, intercambio nativo, planes M9, enterprise y contrato MCP sobre ambos hosts. Escenario de actualización 0.5.0 → 1.0.0 con bytes/hash del artefacto anterior suministrados explícitamente y perfil aislado. No confundir instalación limpia con upgrade. Sin artefacto anterior, upgrade NOT_RUN.
- M9: fixtures TLS nativos para MongoDB y SQL Server con rechazo de credenciales/privilegios incompatibles; nuevos checks MongoDB de índices, validadores y tipos BSON después de up/down/restore. Dependencias T-SQL de nombres calificados, correlación interarchivo exacta y case-preserving con identidades hash; no inferir schema ni collation, no afirmar semántica runtime.
- M10: preparación de políticas, publicación create-only, gate de portfolio, configuración MCP Claude/Codex/VS Code y runner contra Harness Python real fijado por SHA. Runner acumulativo de seis contratos externos y Harness: `tools/validation/validate-v1-contracts.sh`. No ejecuta proveedores ni cambia permisos del IDE.
- Pendientes de código/reconciliación: completar semántica/gramática y paridad nativa por framework/motor más allá de los subconjuntos implementados, topologías MongoDB distintas de standalone, auditoría RNF y gates completos M8, revisar integración de UX y flujos de release en todo el alcance aprobado. El soporte desconocido/no soportado permanece explícito.
- Todas las nuevas verificaciones: NOT_RUN. No trasladar resultados históricos. No pedir validaciones parciales al owner ni activar automerge o publicación. 

`CODE_COMPLETE=NO`; `LOCAL_VALIDATION=NOT_RUN`; `PRODUCTION_GO=NO`; `PUBLICATION_AUTHORIZED=NO`.

## M6–M10 — continuación de implementación (2026-12-04 ART)

Rama `feat/m6-m8-integral-product-delivery`, último checkpoint de código anterior a este registro `d475229901f818f7227346eb4cadf93ace10b692`. Candidato 1.0.0, sin PR ni publicación intermedia.

- M6: descubrimiento acotado de Flyway/Prisma/go-migrate/Goose, fases up/down y verificación de archivos, Liquibase XML/YAML subconjunto seguro, conciliación nativa de repetibles Flyway. UI/CLI conectadas, sin ejecución de SQL importado. Runner Probato PR contra importador SARIF fijado por SHA, completando los seis runners candidatos de contratos. Todos NOT_RUN.
- M7/M9: lecturas no bloqueantes, lock exclusivo durante backup/restore independiente, estado desconocido si se interrumpe el destino, vinculación del journal al plan compilado y checks exactos, relectura de cadena. Pruebas adversariales agregadas. SQL Server: revisión de grupos transaccionales declarados, ledger asociado al motor/version, rollback/savepoint sintéticos, transporte SQLCMD acotado UTF-16LE hexadecimal con longitud comprobada. Control Center en EN/ES/PT.
- Pendientes: cobertura completa y paridad de frameworks, fixtures TLS reales de ambos motores M9, semántica SQL y documental restante, matriz E2E instalada, hardening M7, integración CI opt-in, cierre M8 y ejecución real de contratos M6 y Harness M10. No asumir cierre a partir de los tests escritos.
- Build, format, typecheck, tests, cobertura, matrices reales y VSIX: NOT_RUN; checkout local bloqueado por DNS. Commits efectuados mediante GitHub. No pedir validaciones parciales al owner.

`CODE_COMPLETE=NO`; `PRODUCTION_GO=NO`. Conservar 0.5.0 publicada.

## M6–M10 — continuidad acumulativa 1.0.0 (2026-12-04 ART)

Rama `feat/m6-m8-integral-product-delivery`. Checkpoint funcional `5bd5f281ac7ed85dacfc9f534616ca6f21aac811`. Se interpreta el último mandato del owner como aprobación del alcance M10 Enterprise Database Intelligence & Automation RF-47–50. Sin PR intermedio ni release. Manifest candidato 1.0.0; aceptación pending.

- M6: contratos candidatos de los seis consumidores (Vinculivo, Probato PR, Noditrivo, Contractivo, Orquestivo y Vivativo), CLI, Control Center y tres idiomas. Runners de contrato nativo para cinco consumidores escritos, sin ejecución; queda completar runner real Probato, cobertura de frameworks y paridad UX.
- M7/M8: límites de mensajes MCP y paths, verificación de integridad del artefacto, benchmark y desinstalación; scripts acumulativos Windows/WSL. Pendiente reconciliar RNF por criterio, pruebas adversariales, distribución y calificación exacta. No alterar gates ni aceptar resultados históricos como evidencia del candidato.
- M9: registry de seis motores, onboarding de perfiles, captura nativa read-only candidata de SQL Server y MongoDB mediante cliente Linux confiable, TLS con certificado validado, credencial mínima, límites y redacción. Catálogo SQL Server y drift con dependencias transitivas, proyección T-SQL acotada, análisis documental MongoDB de validadores/campos/índices/TTL con identidades digest. Runtime sintético propio, journal, cleanup y backup/restore independiente preservados. Pendientes gramática y ledger completos, transacciones por topología y semántica, alcance documental completo, runners reales de fuentes TLS, E2E instalado y hardening.
- M10: modelo de portfolio, políticas organizacionales, comparación por ambiente, regresiones, impacto transitivo, evolución, remediación revisable, exportación JSON/Markdown, productores de catálogo de los seis motores, API local MCP stdio y configuración opt-in Harness; CLI/UI y pruebas candidatas. Pendiente validación real en host ArmoTuSitio IDE, cobertura de políticas, integración instalada y revisión de seguridad. No ejecutar remediaciones por evidencia declarada.

Build, typecheck, formato, tests, coverage, matrices y VSIX del nuevo código: NOT_RUN. Checkout local del agente bloqueado por DNS de GitHub; commits confirmados mediante conector GitHub. No solicitar validaciones parciales al owner. La aceptación local futura no sustituye código pendiente. `CODE_COMPLETE=NO`; `PRODUCTION_GO=NO`. La versión publicada 0.5.0 queda intacta.

## M6–M10 — continuidad acumulativa 1.0.0 (2026-12-04 ART)

Rama `feat/m6-m8-integral-product-delivery`. Checkpoint de código `acdd6e912fabc524892b7a0d6748b22196821065`. Sin PR intermedio, release, merge ni aceptación.

- M6: exchange scoped versionado y validado, integración candidata Vinculivo/Probato, creación revisada de manifiesto y operaciones UI/CLI. Pendiente reconciliar contratos reales restantes (Noditrivo, Orquestivo, Contractivo, Vivativo), cobertura completa por framework y onboarding/paridad.
- M7/M8: controles de integridad del artefacto, desinstalación segura y benchmark; scripts acumulativos Windows/WSL preservan regresiones y agregan matriz M9. Pendiente reconciliar todos los RNF, pruebas de plataforma/UX, calificación exacta y publicación oficial.
- M9: SQL Server 2022 Developer 16.0.x.y y MongoDB 8.0.x standalone tienen modelos sintéticos propios, aprobación separada de provisioning/ejecución, políticas de aislamiento, digest de imagen local, límites, journal, checks positivos y negativos, up/down/forward y recuperación exacta con nuevo consentimiento. Backup/restauración nativos candidatos entre targets distintos: mongodump/mongorestore o BACKUP/RESTORE DATABASE; transferencia acotada en memoria, hashes, borrado de buffers, journal de intent/observed y cleanup. CLI y Control Center en tres idiomas conectados. Runners reales escritos, no ejecutados.
- M9 pendiente: captura nativa metadata-only de fuente con TLS/roles mínimos, gramática T-SQL y catálogo/ledger/dependencias completos, política documental/dependencias MongoDB, registry/onboarding integral, cobertura E2E instalada y auditoría de seguridad/compatibilidad del runtime nuevo.
- M10: el roadmap versionado termina en M9 (RF-46); M10 no tiene requisitos de implementación definidos. No inventar cierre.

Validación acumulativa preparada en `tools/validation/validate-v1-windows.sh` y `tools/validation/validate-v1-wsl.sh`. No solicitar ejecuciones parciales al owner. El checkout local del agente sigue bloqueado por resolución DNS; build, typecheck, tests, coverage, matrices reales y VSIX NOT_RUN para este candidato. Los resultados M5 históricos no califican este HEAD. Versión publicada 0.5.0 intacta; manifest 1.0.0 candidato, acceptance pending. `CODE_COMPLETE=NO`; `PRODUCTION_GO=NO`.

## M6–M10 — ampliación de alcance (2026-12-04 ART)

Rama `feat/m6-m8-integral-product-delivery`, base main `bd31c8b338016412e4fcc40da202a2d6ac24ffbf`. El owner exige una única versión 1.0.0 y un único PR para M6–M10. Se mantienen commits anteriores hasta `471ca55dada863d1483ee462c1462c1395788681`. M9 ahora obligatorio (SQL Server y MongoDB). Primer código M9: segmentación estática T-SQL, comparación de metadatos MongoDB declarados, CLI y regresiones. No habilitan ejecución, captura ni autoridad. M10 carece de definición versionada. Pendientes: parser y semántica completos, captura nativa, runtime aislado y recovery de ambos motores, integración UI/i18n, matrices reales; completar M6–M8, definir M10, scripts acumulativos y aceptación exacta. Build/tests NOT_RUN; sin PR, merge ni release. `CODE_COMPLETE=NO`, `PRODUCTION_GO=NO`. Manifest candidato 1.0.0; release/acceptance.json pending. La versión publicada previa 0.5.0 permanece intacta.

## M5 — calificación local integral 0.5.0 (2026-12-04 ART)

Owner: Drako01. Rama `feat/m5-evidence-quality-gates-050`. Ambas ejecuciones completas sobre `8c191ba478ace5c97c0d8196cfb321a83068c40b`, Node 22.16.0, pnpm 10.11.0; exit/validation/tee 0.

| Control | Windows | WSL Ubuntu |
| --- | --- | --- |
| Regresiones M3–M5 | 100 PASS, 5 SKIP, 0 FAIL | 104 PASS, 1 SKIP, 0 FAIL |
| Suite completa y coverage | 1102 PASS, 7 SKIP, 0 FAIL (1109) | 1106 PASS, 3 SKIP, 0 FAIL (1109) |
| Coverage gate (líneas/ramas/funciones) | 97.36 / 90.67 / 95.74 % | 97.37 / 90.74 / 95.74 % |
| Formato, TypeScript, build, benchmark, SQLite real | PASS | PASS |
| Docker M3/M4 y M5_SERVER_MATRIX | No requerido | PASS |
| PostgreSQL 16.16, MySQL 8.4.4, MariaDB 11.4.5; abrupt recovery | No requerido | PASS |
| TLS MySQL y MariaDB | No requerido | PASS |
| VSIX instalado, VS Code 1.147.0 y 1.149.0 | PASS | PASS |
| Resultado final | M5_WINDOWS=PASS | M5_WSL=PASS |

Evidencia de logs completos aportados por el owner (SHA-256 de bytes recibidos):

- Windows: `persistivo-m5-windows-20261204-143855-oh4i5T.log`, SHA-256 `457cb6c1beeea6d36ab2d75e0cf839973e0aea335088b2159c6138c5005feb81`; 14:38:56–14:44:15 ART; VSIX local `d77a31b70f86ae7d8de091fc84da9f89c4f980ac8f9cf6e5ddf5816c21e004ce`.
- WSL: `persistivo-m5-wsl-20261204-143907-gEzoR8.log` (captura final adjunta), SHA-256 `90037c543f6dc5a76f21c72e5439abf8bf69750e4efdc72b31398e21ebef7aca`; 14:39:07–16:01:09 ART; VSIX local `fbb47e1ac51516df41b06271483f2ad6ecdfc493e7af422af9108f39c8d2af08`.

Se acredita M5.G local para el alcance soportado y ejecutado. Las capturas parciales y fallidas previas son históricas. Se finaliza exclusivamente metadata/documentación de aceptación; código, tests, workflows y gates no cambian. Los VSIX locales no se equiparan al artefacto CI: Quality debe aprobar el HEAD del PR, y publicación exige igualdad del árbol mergeado y artefacto oficial exacto. No se declara certificación universal ni se cierran automáticamente RF individuales sin trazabilidad específica. M5_CI=PENDING; RELEASE_PUBLISHED=NO. M6–M8 no iniciados en esta rama.

## M5 — segunda calificación local (2026-12-04 ART)

Windows y WSL sobre `d428d88e31d584e243ef4e6e8c8966476a0e2d82`: Prettier, TypeScript y build PASS; regresiones M3–M5 Windows 100 PASS / 5 SKIP, WSL 104 PASS / 1 SKIP, ambos 0 FAIL. Suite completa Windows 1099 PASS / 3 FAIL / 7 SKIP, WSL 1103 PASS / 3 FAIL / 3 SKIP (1109 tests por plataforma). Los tres fallos corresponden a los enlaces relativos a M5_EVIDENCE_QUALITY.md de los README públicos EN/ES/PT, rechazados por el contrato HTTPS de Marketplace. Se convierten a URLs públicas absolutas; se preservan las referencias JPEG inmutables y los tests. La ejecución se detuvo en etapa 08: coverage gate, benchmark, matriz real de servidores y VSIX todavía NOT_RUN. La primera captura WSL sobre `d1b91b2` está incompleta y no acredita resultados. Aceptación pending; no PR ni publicación. Repetir calificación sobre el SHA corregido.

## M5 — candidato 0.5.0 para calificación local (2026-12-04 ART)

Base: PR #38 mergeado, v0.4.0 publicada. Main base `fa0d8ce82ea8859b866a46a66afb5598c3928445`. Rama `feat/m5-evidence-quality-gates-050`. Último checkpoint funcional previo a metadata y regresiones SQLite: `cb6359f2d06937b13f9cb6662e53f6b1d1f31f49`. Sin PR, merge ni inicio de M6.

Se incorporaron los cuatro bloques pendientes: cancelación nativa con marcadores explícitos y revisión parcial; baseline archivado por digest y selección CLI/UI; flujos de Control Center en tres idiomas, privacidad, diagnóstico acotado y locks; manifest, aceptación pending, scripts y documentación. Se mantienen los controles M3/M4 y se agregan aserciones de M5 en motores reales. La evidencia local/importada no autoriza publicación y el baseline histórico no autenticado no concede PASS. Los journals antiguos sin timestamps o cancelación explícita conservan incertidumbre.

M5_IMPLEMENTATION_CANDIDATE=READY; M5_CODE_COMPLETE=NOT_VERIFIED; M5_WINDOWS=NOT_RUN; M5_WSL=NOT_RUN; M5_CI=NOT_RUN; M5_QUALIFICATION_GO=NO. El checkout local del asistente no estuvo disponible por DNS: no se ejecutaron build, typecheck ni suites. El owner puede iniciar las validaciones documentadas en [M5_EVIDENCE_QUALITY.md](M5_EVIDENCE_QUALITY.md); Windows primero, luego WSL con idéntico FINAL_SOURCE_SHA. No marcar criterios PASS hasta recibir evidencia exacta. No abrir PR ni publicar antes de revisar ambos logs y resolver fallos.

## M4 — aceptación local acumulativa y candidato de release 0.4.0 (2026-12-04 ART)

Base M3: PR #37 mergeado, v0.3.0 publicada. Rama `feat/m4-integrity-rollback-040`. El owner autorizó el cierre con validaciones incrementales, sin repetir la suite local completa tras cada corrección.

| Control | SHA evaluado | Resultado owner |
| --- | --- | --- |
| Windows integral | `fa1e7a3ba0e44053dd1d0d0c723a07efef3c8ba4` | M4_WINDOWS=PASS, 1067 PASS / 5 SKIP / 0 FAIL; SQLite, coverage, benchmark y VSIX PASS |
| WSL suite y matriz M3 | `fa1e7a3ba0e44053dd1d0d0c723a07efef3c8ba4` | 1069 PASS / 3 SKIP / 0 FAIL; SQLite, coverage, benchmark, M3_DOCKER_MATRIX PASS; M4 PostgreSQL interrumpió esa corrida |
| Evidencia de checkpoints largos | `77cf2f43100a64dc1a3925f5bf4d3577bec6f0de` | 2/2 PASS; PostgreSQL avanzó hasta el escenario negativo de transporte |
| Regresiones de transporte y restore | `1c64957e52c95cdf7f01e59635816cb358ab77a0` | Build PASS, 12/12 PASS |
| M4 PostgreSQL y MySQL reales | `1c64957e52c95cdf7f01e59635816cb358ab77a0` | M4_POSTGRESQL_WORKSPACE_REAL=PASS, M4_MYSQL_REAL=PASS, M4_CORRECTIONS=PASS |
| M4 MariaDB y recuperación abrupta | `1c64957e52c95cdf7f01e59635816cb358ab77a0` | M4_MARIADB_REAL=PASS; M4_ABRUPT_SQLITE/POSTGRESQL/MYSQL/MARIADB=PASS |
| TLS host nativo | `1c64957e52c95cdf7f01e59635816cb358ab77a0` | MySQL y MariaDB PASS según reporte owner; cliente de cada familia instalado; Node 22.16.0 |
| VSIX WSL | `1c64957e52c95cdf7f01e59635816cb358ab77a0` | PASS, editores 1.147.0 y 1.149.0, SHA-256 `3b2ed606c5d833a6839c283c63f06e956500bd137096afd60aa76711700c925c` |

Evidencia local acumulativa, no una nueva corrida integral sobre el SHA final. No se afirma equivalencia del VSIX local con el futuro artefacto CI: el flujo oficial exige Quality y Installed VSIX E2E sobre el HEAD del PR y verificación del árbol mergeado. Se finalizan metadata de release, documentación y formato mecánico de tests; sin modificar runtime ni expectativas. M4.G local PASS para el subset soportado; permanecen explícitos los límites de RF individuales en la documentación. CI_GATE=PENDING; RELEASE_PUBLISHED=NO; M5_STARTED=NO. No certifica bases fuente, RPO/RTO ni compatibilidad productiva externa.

---

## M4 — correcciones de ejecución y restore (2026-12-04 ART)

Evidencia owner sobre `77cf2f43100a64dc1a3925f5bf4d3577bec6f0de`: PostgreSQL superó 17/17 operaciones y los diez checks de fase/finales; el caso negativo de interrupción devolvió PASS en lugar de INCONCLUSIVE (test línea 164). MySQL superó setup/up/down/forward, transferencia y cleanup; un caso negativo de restauración devolvió INCONCLUSIVE en lugar de FAIL (test línea 71). Los dos wrappers Docker descartaban el tercer argumento de execute; se preserva el fault aprobado en ambos. En restore MySQL/MariaDB, una diferencia ya observada de snapshot o invariante no puede degradarse a UNKNOWN al consultar un agregado indefinido; la falta de observación sin divergencia probada sigue siendo INCONCLUSIVE. Se agregan regresiones y etiquetas de escenario a los asserts reales. Pendiente verificar ambos motores y matriz restante. No PR, release ni M5; no se acredita ningún resultado nuevo hasta disponer de evidencia.

---

## M4 — tercera calificación local y corrección de evidencia PostgreSQL (2026-12-03 ART)

Windows PASS y WSL suite PASS sobre `fa1e7a3ba0e44053dd1d0d0c723a07efef3c8ba4`; regresiones M4 69/71 PASS, 0 FAIL, skips de plataforma 3/1. WSL se detuvo en etapa 14, PostgreSQL M4: tres checkpoints PASS y 11/17 operaciones durables observadas; el ID generado m4_idempotence_backfill produce nombres de evidencia de 82/84 caracteres antes de .json. El publicador admite esa gramática, pero su verificación de lectura rechazaba todo nombre superior a 80. Se admite únicamente la gramática reservada de checkpoints M4 y se agregan regresiones del round-trip y del sink/review. No se amplía el límite genérico ni se desactiva la comparación. Nueva calificación pendiente; no PR ni release.

---

## M4 — segunda calificación local (2026-12-03 ART)

Windows y WSL sobre `bb2b6994a3dc6cd1386bbfa397663d3a10744fdc`: Prettier, TypeScript y build PASS. Regresiones selectivas: Windows 67 PASS / 2 FAIL / 3 SKIP; WSL 69 PASS / 2 FAIL / 1 SKIP. Ambas fallas derivan de alias mutables en fixtures: el test de índices mutaba el mismo objeto compartido entre motores y el plan de backfill reutilizaba una referencia para ambos pases (structuredClone preserva alias internos). Se independizan las referencias y se agregan aserciones de aislamiento; no se alteran validadores ni expectativas negativas. Pendiente repetir gates en el SHA corregido; matriz real de servidores, suite integral y VSIX NOT_RUN en esta calificación.

---

## M4 — primera calificación local y corrección de fase restore (2026-12-03 ART)

Windows y WSL sobre `b94c5121770581af7dc8b88924ded7be763e4883`: toolchain, frozen install y Prettier PASS; Windows publicó normalización de 52 archivos. Typecheck FAIL TS2322 en host.ts:242 por fase restore ausente en OperationPhase. Se agrega restore al catálogo de fases existente y regresión de aprobación/panel en los tres idiomas, sin alterar autorización ni gates. Build, tests, Docker y VSIX NOT_RUN; repetir calificación local en ambos entornos. Sin PR ni aceptación.

---

## M4 — candidato para validación local (2026-12-03 ART)

Rama `feat/m4-integrity-rollback-040`, base M3 publicada. HEAD funcional `9a484c9094d1435453913873159724fd7b3715a2`. Implementación candidata RF-24–32, checkpoints PostgreSQL, compensación, restore independiente, fallos deterministas, contención cancelable, evidencia durable y UI. Ver [M4_INTEGRITY_RECOVERY.md](M4_INTEGRITY_RECOVERY.md).

Checkout local bloqueado por DNS; cambios publicados mediante conector GitHub. Formato, typecheck, build, suite y calificación NOT_RUN. Entrega al owner para calificar Windows y WSL con SHA final idéntico. No se certifica completitud sin evidencia ni se abre PR, publica o inicia M5.

M4_IMPLEMENTATION_CANDIDATE=READY_FOR_LOCAL_VALIDATION | M4_CODE_COMPLETE=NOT_VERIFIED | M4_QUALIFICATION_GO=NO | M4_PR_CREATED=NO | M5_STARTED=NO

---

## M4 — checkpoint acumulativo de implementación (2026-12-03 ART)

Rama `feat/m4-integrity-rollback-040`, base `a9f89dfb0a489d43273156acf93ad33159fdb4f2`. M3 v0.3.0 publicado. HEAD de código de referencia `3a6754dd59e13ff55fa35f30da4557468c030430`; esta actualización documental es posterior. Sin PR, sin cambios en main, sin inicio M5.

Commits funcionales: `c6bd41f` agregados exactos; `5ac3496` proyecciones; `13af177` checkpoints; `5a802e5` journal de checks; `cbee185` aprobación restore; `115ceef` invariantes PG; `0bfac65` compensación y recibo consumidor; `7952af5` contención real; `67d6242` pruebas y scripts; `d49184a` corrección de framing y recuperación; `3a6754d` parámetros nativos.

Los cambios amplían el runtime existente, sin reemplazar M3. La matriz de calificación completa no se ejecutó: GitHub accesible mediante conector, checkout local bloqueado por DNS. Prettier, typecheck, build, pruebas y coverage NOT_RUN. No se acredita ningún gate sin evidencia. Pendientes de código: paridad PG para checkpoints intermedios, compensación y expand/contract; recibo PG durable y ligado al journal; escenarios negativos de restore y fault injection por motor; integración verificable de evidencia Contractivo y paridad UI/CLI. Ver [M4_INTEGRITY_RECOVERY.md](M4_INTEGRITY_RECOVERY.md) y [checklist integral](upgrades/CHECKLIST.md). No solicitar validación owner ni abrir PR hasta cerrar implementación.

M4_CODE_COMPLETE=NO | M4_QUALIFICATION_GO=NO | M4_PR_CREATED=NO | M5_STARTED=NO

## M4 — inicio autorizado y CI exclusivamente pre-merge (2026-12-03 ART)

Base mergeada: `a9f89dfb0a489d43273156acf93ad33159fdb4f2` (PR #37). Rama acumulativa: `feat/m4-integrity-rollback-040`. El owner autorizó comenzar desarrollo mientras M3 se publicaba; regla de continuidad actualizada sin desactivar gates. Publish M3 run 47235644728 completó los cinco jobs con SUCCESS; GitHub Release v0.3.0 contiene los seis assets requeridos.

Commits de referencia: `732d344393cba690664ec349838613da879a3b0d` continuidad; `0fba6e9f58292df70d091833b4e703033916852c` Quality exclusivo de PR a main, sin repetición post-merge, con regresiones de triggers y reutilización del VSIX exacto; `b2016ceb6c189f78e211805eb629ce277d6711a2` checks de integridad compuesta y FK por tuplas para el compiler relacional existente. PostgreSQL parity, DSL completo, integración y calificación M4 siguen pendientes. Diez comprobaciones estáticas de los workflows sobre los archivos remotos coinciden; suite completa NOT_RUN en esta sesión. No se abrió PR; no se inició M5.

M4_CODE_COMPLETE=NO; M4_QUALIFICATION_GO=NO; PRODUCTION_GO=NO. Continuar RF-24–32 en la misma rama antes de solicitar validación local. No actualizar aceptación de release a qualified sin evidencia.

---

## M3 — aceptación local del candidato 0.3.0 (2026-12-03)

Owner autorizó PR con AutoMerge y publicación condicionada a los gates. Se revisaron los logs completos de calificación:

| Evidencia | SHA de código evaluado | Resultado |
| --- | --- | --- |
| Windows integral | `76fbe7690b42e47e056dfe0de52ea3d40750d589` | 1035/1040 PASS, 0 FAIL, 5 SKIP específicos de plataforma; M3 41 PASS/3 SKIP; coverage 97.90/92.22/97.14; benchmark 359.47 ms; SQLite y VSIX 1.147.0/1.149.0 PASS |
| WSL integral hasta Docker | `76fbe7690b42e47e056dfe0de52ea3d40750d589` | 1037/1040 PASS, 0 FAIL, 3 SKIP específicos de plataforma; M3 43 PASS/1 SKIP; coverage 97.91/92.24/97.14; benchmark 358.21 ms; SQLite y M3_DOCKER_MATRIX PASS; TLS MySQL falló, posteriormente corregido |
| WSL revalidación selectiva | `adb64c9d8518cbe8a283543e6b04a7d30878e359` | Formato, TypeScript, build, Docker preflight, MySQL TLS, MariaDB TLS y VSIX 1.147.0/1.149.0 PASS; EXIT_CODE=0 |

Entre los SHA evaluados solo cambiaron fixture TLS, runner de revalidación y documentación; el runner comprobó el diff y los digests de las tres imágenes coinciden. No se transfieren resultados a código funcional diferente. La corrección fija permisos de los certificados sintéticos bajo umask 077, verifica hashes y configuración efectiva dentro del contenedor, y conserva VERIFY_IDENTITY. No se modifica el adaptador productivo.

SHA-256 de los logs suministrados por el owner (referencia local, no artefactos CI):

- Windows: `70e5a2cc1894e9490a28114504f80d29d637455f93d71213f97ff05254125298`.
- WSL integral: `b0c55992c35478199a1885fe4e64b524600b5a3d3bc60f28e11716aaa875c907`.
- WSL selectivo: `4578a0e835e9dc3a13f635638e7c0545496075adc3c1f1539b3e20232a868fdb`.

VSIX local Windows: `cb1cd502bd5f8b57e2338b9c66d1b0f002cb6a2c1aa158761ae88b9d903606c8`. VSIX local Linux: `36b44569a2527d065d7ee291c48c77221f1ae914a45c5259f82cb4038cd2b6f9`. Son artefactos de calificación local; el publicado será exclusivamente el artefacto instalado y verificado por CI sobre el HEAD del PR.

Imágenes reales: PostgreSQL 16.16 `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`; MySQL 8.4.4 `sha256:23818b7d7de427096ab1427b2e3d9d5e14a5b933f9a4431a482d6414bc879091`; MariaDB 11.4.5 `sha256:49117dcc565cf51aa57ac5fca59ab31213402ff0eae6ffc13c46a37b938f7e4b`. SQLite 3.49.1 real PASS. Se mantienen los límites del subset tipado y bloqueo de cleanup interrumpido en Windows.

LOCAL_QUALIFICATION=PASS; ACCEPTANCE=qualified; M3_LOCAL_GATE=PASS; CI_GATE=PENDING; PUBLICATION_CONDITIONAL_ON_CI=YES; RELEASE_PUBLISHED=NO. Los estados de desarrollo anteriores son históricos. Cierre de publicación únicamente tras los cuatro checks obligatorios, igualdad de árboles y workflow publish exitoso. No se certifican capacidades fuera del subset calificado.

---

## M3 — causa probable del error TLS 2026 localizada

El runner m3-common.sh establece umask 077 para proteger logs. El fixture anterior creaba el directorio tls con mkdir(mode 0755) y los certificados con OpenSSL, operaciones sujetas a umask: resultan 0700 y 0600 respectivamente. Solo el server.key recibía chmod 0644. Por ello el usuario mysql no tenía acceso a la CA, certificado o directorio copiado/montado. Reproducción local aislada confirma esos modos con OpenSSL 3.5.5; chmod explícito corrige los permisos manteniendo el padre mkdtemp en 0700. Se fijan y comprueban los modos antes de copiar y se verifican hashes como usuario mysql en el contenedor. Esta es una causa concreta de configuración que se corrige; su relación definitiva con el error 2026 depende del nuevo ensayo real. No se cambia umask global ni se reduce la seguridad del adapter. Pendientes: MySQL TLS, MariaDB TLS, VSIX Linux; no aprobación ni publicación.

---

## M3 — revalidación TLS y fixture sin bind mount (2026-12-03)

SHA ddc799db6bf32c844e56a88f9e2a65d667480a7b: revalidación selectiva con formato/typecheck/build y Docker PASS, cadena e IP X.509 PASS; MySQL 8.4.4, cliente 8.4.13, OpenSSL 3.5.5. Native error 2026 persiste; categoría TLS_REASON_UNCLASSIFIED. No se conoce la causa exacta. MariaDB TLS y VSIX WSL NOT_RUN. No aceptación.

El fixture elimina la dependencia del bind mount de Docker Desktop/WSL, crea el contenedor detenido, copia los certificados al filesystem del contenedor antes del inicio y verifica hashes desde el usuario mysql y configuración de TLS efectiva. Exige transporte seguro y TLS 1.2/1.3. En caso de fallo, se conserva la línea de error TLS del cliente exclusivamente sintético, sanitizada/acotada, y se contrastan conexión TCP nativa desde el contenedor y negociación OpenSSL por loopback con CA/IP estrictas. No se sustituye el cliente host ni se rebaja VERIFY_IDENTITY. El fallo original no se transforma en PASS. No se cambia código del producto. Repetir --resume-tls sobre el SHA de calificación completa 76fbe7690b42e47e056dfe0de52ea3d40750d589. No PR hasta PASS.

---

## M3 — segunda calificación local y bloqueo TLS (2026-12-03)

SHA evaluado: `76fbe7690b42e47e056dfe0de52ea3d40750d589`. Evidencia del owner: Windows 1040 tests (1035 PASS, 0 FAIL, 5 SKIP), regresiones M3 41 PASS/3 SKIP, cobertura gate 97.90/92.22/97.14, benchmark mediana 359.47 ms, SQLite 3.49.1 PASS, VSIX 0.3.0 calificado 1.147.0/1.149.0, sha256 cb1cd502bd5f8b57e2338b9c66d1b0f002cb6a2c1aa158761ae88b9d903606c8. M3_WINDOWS=PASS. WSL 1040 tests (1037 PASS, 0 FAIL, 3 SKIP), regresiones M3 43 PASS/1 SKIP, cobertura 97.91/92.24/97.14, benchmark mediana 358.21 ms, SQLite real PASS, PostgreSQL 16.16, MySQL 8.4.4 y MariaDB 11.4.5 y recuperación real (incluyendo los dos límites de create) PASS. M3_DOCKER_MATRIX=PASS. MySQL TLS: servidor definitivo y constraints PASS, captureServerSource bloqueó con SERVER_METADATA_BLOCKED_TLS, cliente 8.4.13-0ubuntu0.26.04.2. El log no contiene la razón nativa exacta; no se atribuye causa definitiva. MariaDB TLS y VSIX WSL NOT_RUN.

Se mejora el fixture (extensiones X.509 explícitas, verificación estricta de cadena/IP, diagnóstico sintético sin stderr crudo) y se agrega revalidación selectiva TLS/VSIX que verifica el diff desde el SHA anterior. No se cambia código del producto, no se debilita TLS, no se aprueba aceptación. Los logs nuevos deben confirmar ambos TLS y VSIX. No hay PR, automerge ni publicación hasta acreditar los gates pendientes.

---

## M3 — primera validación local del candidato (2026-12-03)

SHA evaluado: `e4c17179138490f122e9026ad0da8bb5eea9e9e7`. Windows: Node/pnpm, dependencias y Prettier tras normalizar PASS; TypeScript FAIL TS2353 en relational-command.ts (observer suministrado al adaptador de fuente, no a recovery). WSL: primer intento argumento SHA literal inválido; segundo intento toolchain y dependencias PASS, formato FAIL en 56 archivos no publicados por el fallo Windows. No se ejecutó build, suite, Docker ni VSIX en estos logs.

Corrección: mover observer a recoverRelationalOwnership, que sí admite RuntimeObserver; conservar los callbacks de aprobación de fuente. En modo explícito --normalize-format se publica el commit exclusivamente mecánico tras format:check, antes de TypeScript; los gates completos se ejecutan sobre ese SHA y la aceptación sigue pending. No se alteró el código de seguridad ni se omitieron checks. Repetir Windows y después WSL sobre su SHA final. Los resultados posteriores siguen NOT_RUN; no hay PR.

---

## M3 — runners de validación local

Se agregan `tools/validation/validate-m3-windows.sh`, `validate-m3-wsl.sh` y el helper `m3-common.sh` con logs fechados, etapa final, código de salida, SHA idéntico y opciones explícitas para formato y dependencias. Ver `docs/tests/M3-CANDIDATE.md`. Cambio de tooling/documentación únicamente; calificación pendiente sobre el nuevo HEAD. No se abrió PR ni se alteró la aceptación.

---

## M3 — candidato 0.3.0 (2026-12-03)

Rama activa: `feat/m3-isolated-rehearsal-030`. Base main: `88a07a7d6361c5379a53dfded16b746957ca1f14`. Último checkpoint de código antes de congelación: `8d8f4a3b895be494f211cf628f72fe62226b07d9`; el commit que introduce esta entrada cambia el manifest a 0.3.0 y mantiene release/acceptance.json pending. Obtener el SHA exacto del HEAD para calificar, o el descendiente de normalización mecánica de Prettier si fuese necesario. No transferir PASS histórico de `1a92ab984fc54cb4ffed74def0b120df817365cd`.

En esta ejecución: publicación/lectura segura de receipts privados incluso con hardlink temporal tras interrupción; código de error nativo exacto de MySQL/MariaDB; binding del target solo tras receipt+journal; cancelación del cleanup en vuelo; snapshot incompleto enlazado al journal ausente; regresión real de muerte del proceso durante cleanup; harness Docker del servicio workspace PostgreSQL y matriz de provisioning/restore/cancelación para los motores de servidor. Los incrementos anteriores incluyen los cuatro adaptadores, approvals, fixtures, snapshots, autoridad y trazabilidad, journals, UI trilingüe y pruebas. Referencias RF-16–23: docs/M3_ISOLATED_REHEARSAL.md.

La implementación escrita se entrega como candidato, no como acreditación de cobertura integral de cada RF. El entorno de edición remota no pudo ejecutar checkout/build/Prettier/tests/VSIX; las nuevas pruebas son NOT_RUN. No se conocen resultados del candidato y no se garantiza ausencia de defectos. En particular la prueba final de equivalencia de rutas reales y comportamiento de los hosts instalados corresponde a la calificación del owner. Las limitaciones deliberadas son los subsets soportados y la limpieza interrumpida Windows bloqueada; no se aprueban excepciones. La próxima operación es ejecutar la calificación definitiva descrita en docs/tests/M3-CANDIDATE.md, registrar resultados y corregir cualquier defecto reproducible antes de autorizar PR. Ningún gate de producción, publicación o aceptación se ha abierto.

VERSION_TARGET=0.3.0; CANDIDATE_PREPARED=YES; M3_CODE_COMPLETE=UNVERIFIED; M3_IMPLEMENTATION_COMPLETE=UNVERIFIED; RELEASE_CANDIDATE_READY_FOR_QUALIFICATION=YES; QUALIFICATION_GO=NO; PRODUCTION_GO=NO; PUBLICATION_AUTHORIZED=NO; PR_CREATED=NO; AUTOMERGE=NO.

---

## M3 — integración acumulativa posterior (2026-12-03)

Rama `feat/m3-isolated-rehearsal-030`. Checkpoint previo a la actualización de documentación: `c17e7f69adccaabdf2d332cc3fb6462ca49f170f`. Desde 00b76d03 se incorporaron: binding de plan y orden observado; revalidación de fuente SQLite y publicación atómica; reconciliación PostgreSQL de snapshots y journal; cancelación de transporte; intent/result de cleanup aprobado; probes de constraints; snapshots fallidos persistidos; riesgos y estados en Control Center; CLI con challenge exacto; entrypoints de operador unificados; ENOSPC y harness real de interrupción post-provisioning para PostgreSQL/MySQL/MariaDB. La actualización posterior incluye correcciones al harness y documentación. Consultar HEAD exacto antes de validar.

Las nuevas suites y harnesses están escritos pero NOT_RUN en este HEAD. No se transfiere el PASS del owner sobre el checkpoint anterior. No se afirma cierre integral de RF-16–23: falta demostrar cobertura completa de fallos durante create (antes de receipt final), equivalencia de los entrypoints y comportamiento instalado de Control Center. Windows interrupted cleanup sigue bloqueado por diseño. No se publicó 0.3.0, no se abrió PR ni se cambió manifest. No solicitar otra validación parcial al owner.

M3_CODE_COMPLETE=NO; M3_IMPLEMENTATION_COMPLETE=NO; QUALIFICATION_GO=NO; RELEASE_CANDIDATE_READY_FOR_QUALIFICATION=NO; PRODUCTION_GO=NO; PUBLICATION_AUTHORIZED=NO.

---

## M3 — checkpoint acumulativo posterior a validación del owner (2026-12-03)

Rama `feat/m3-isolated-rehearsal-030`. Código previo validado por owner: `ce92f90ab885fd894720c4174662a8cca3c75425`, con correcciones de README/formato en `1a92ab984fc54cb4ffed74def0b120df817365cd`. Owner informó Windows suite PASS y cobertura 97.81/92.20/97.10%, WSL typecheck/build y 15/15 regresiones M3; luego indicó Linux correcto. No se recibieron logs separados de MySQL/MariaDB para ese SHA. No extrapolar al nuevo código.

Checkpoint de código: `00b76d031b37c1602a6af4c35232c9cf8254369e`. Implementación efectiva adicional:

- 2073a571: checkpoints privados por recurso y recuperación parcial de provisioning.
- 49c9d673: tipos opacos SourceReadOnly/OwnedDisposable y pruebas de intercambio.
- 27e84162: snapshots PostgreSQL por etapa, datos digeridos y comparación M2.
- ab967c10: fixture comercio PostgreSQL y precisión DECIMAL nativa; SQLite unidades enteras.
- 595cacf7: clasificación durable de fallo SQL/transporte/cancelación, stop estricto.
- 95d71967: snapshots ligados a cadena de journal y revalidación DNS/perfil.
- 9d86478a: exclusión interproceso local y regresiones de PID muerto y concurrencia.
- 1e4b7c14: revalidación de aislamiento antes de cleanup y harness real de fixtures de servidores.
- 9676e3f8: pruebas de interrupción abrupta, consentimiento nuevo y tampering.
- e195d399: intent privado PostgreSQL previo a create, resolución de candidato por nonce exacto.
- e7624738: intents MySQL/MariaDB por recurso y resolución conservadora de candidato exacto.
- 00b76d03: trazabilidad source SHA/JSON pointer de statements relacionales.

Continuar integración y regresiones de todos los entrypoints, cobertura adversarial y reconciliación de snapshots/journal. No afirmar cierre integral sin revisión de contratos y pruebas de código. Exclusión interproceso se limita a mismo host/namespace de PID; Windows interrupted cleanup sigue bloqueado. No recuperar autoridad de journals importados; nunca replay. No se ejecutó typecheck, build, Prettier, tests ni VSIX para el nuevo SHA; las regresiones nuevas son NOT_RUN. No abrir PR parcial. Manifest permanece 0.2.0 hasta completar M3; owner ejecutará calificación final en local.

M3_IMPLEMENTATION_COMPLETE=NO; M3_CODE_COMPLETE=NO; VERSION_TARGET=0.3.0; RELEASE_CANDIDATE_READY_FOR_QUALIFICATION=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO; PUBLICATION_AUTHORIZED=NO; PR_CREATED=NO; AUTOMERGE=NO.

---

## M3 — implementación acumulativa (2026-12-03)

Rama: `feat/m3-isolated-rehearsal-030`. Base main: `88a07a7d6361c5379a53dfded16b746957ca1f14`. Último checkpoint de código: `37da7d1d1497ff6bbbc44d20ecb172a822298268`; el commit documental posterior no cambia el código. Resolver HEAD exacto antes de calificar.

M2: PR #35 y #36 merged; Quality del #36, SHA 2a79f968c5ab6547abe41dfb17d6e0c636b87082, run 47195765040, cuatro jobs SUCCESS. GitHub Release v0.2.0 publicado; owner confirmó publicación. Receipts de registries no verificados independientemente en esta sesión.

Código incorporado en M3:
- 4d531506: exclusión local por root, approvals de un solo uso ligados a ejecución y expiración, guardas de rollback.
- 9fbc6197: journal v2 y cleanup explícito, lectura v1 conservada, estados de interrupción y residuos.
- 6076d845: fixture comercio determinista en SQLite/MySQL/MariaDB, seed/clock, tenants, orders, payments, FKs, nulos y duplicados; dinero en unidades menores enteras; Docker sin pull implícito y sin reconexión automática.
- ce538c2e: canal CLI opt-in para aprobar cada digest exacto, estados localizados de historial.
- ad69af3f: intent durable de provisioning y revalidación de identidad del receipt.
- 4307f2f2: clasificación de fallos de operación sin volcar secretos.
- 2df4ca2b: CLI de rehearsal PostgreSQL, verificación de approvals y límites de snapshots.
- 833bc313, a0f82c00, 37da7d1d: snapshots antes/después, hashes por etapa, drift M2 reutilizado, evidencia enlazada, límites y detección de adulteración; UI en tres idiomas.

Pruebas nuevas: `tests/m3-*.test.mjs`, incluidas regresiones de aprobación, journal, fixture real SQLite, CLI, clasificación de errores y presupuesto de snapshots. Todas NOT_RUN. Checkout local no disponible (DNS), pnpm/Prettier no disponibles. Typecheck, formato, build, suites de cuatro motores, Quality y VSIX instalado NOT_RUN para este HEAD. No se reutiliza PASS de M2.

Pendientes concretos: RF-16, tipos de autoridad separados y prueba adversarial de intercambio source/target; RF-17/23, receipts recuperables por recurso individual ante crash antes de completar provisioning; RF-19, fixture común en PostgreSQL y DECIMAL nativo; RF-20/21, integrar fallos y snapshots/drift PostgreSQL con evidencia persistida, asegurar equivalencia entre engines; RF-22/23, pruebas adicionales de disco lleno, cancelación de cleanup, interrupción abrupta y tampering por plataforma. Windows interrupted cleanup sigue bloqueado. Reentrada excluida en proceso, no se afirma exclusión entre procesos. No ejecutar fuentes ni reintentar SQL por recovery. Continuar estos pendientes en la misma rama; no crear PR parcial ni cambiar manifest hasta cierre integral.

M3_IMPLEMENTATION_COMPLETE=NO; M3_CODE_COMPLETE=NO; VERSION_TARGET=0.3.0; RELEASE_CANDIDATE_READY_FOR_QUALIFICATION=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO; PUBLICATION_AUTHORIZED=NO; PR_CREATED=NO; AUTOMERGE=NO.

Ver [M3_ISOLATED_REHEARSAL.md](M3_ISOLATED_REHEARSAL.md) para contratos y alcance.

---

## M2 — cierre bajo mandato del owner

Rama acumulativa: `feat/m2-static-intelligence-020`. Base del paquete: `1af4281700248e355ea7f2fc7a19fc668903273e`. Checkpoint previo: `78e420728e5928d98595787db01fda84ad7b955e`.

Owner exige cierre integral, no PR parcial. CODE_COMPLETE, QUALIFICATION_GO y PRODUCTION_GO no son intercambiables; PRODUCTION_GO sigue sujeto a los gates M8 del prompt maestro. PR_CREATED y AUTOMERGE solo se acreditan después de crear el PR y habilitar AutoMerge realmente; no pueden ser precondiciones literales de la creación del mismo PR. No se autoriza release ni bypass de checks.

Correcciones de esta sesión: DML relacional con JOIN/USING/FROM o varios targets queda unsupported; UPDATE filtrado mantiene riesgo alto de selectividad no demostrada (también PostgreSQL); revisión de política y gate usan el mismo instante actual, no se reactivan excepciones expiradas mediante asOf histórico, y un asOf futuro se rechaza en el gate actual. Standalone policy-review histórico conserva semántica determinista. Pruebas de regresión agregadas, NOT_RUN. Checkout reintentado: DNS de github.com sigue fallando, pnpm no disponible. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO; PR_CREATED=NO; AUTOMERGE=NO.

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

---

# Persistivo — continuidad operativa

Updated: 2026-12-02 UTC. Package 3/5 — Complete Product Experience.

## 0.1.1 — automatic release repair (2026-12-02)

- PR #32 merged at `161e48fb37a5d602d15fe0f40b305af16ae8d59b` with failed installed E2E (Quality 46974168438): all three offline-core jobs and public JPEG byte checks passed, but VSCE packaging failed before host startup. Its original stderr was suppressed. Remove the unmatched PNG screenshot glob and surface bounded VSCE subprocess diagnostics; exact cause awaits a successful rerun.
- Owner requires publication on merge into main, including GitHub Releases, Marketplace and Open VSX. The publish workflow triggers automatically on manifest/acceptance changes, skips unchanged versions except the explicitly authorized, exact-base 0.1.1 repair, and rejects downgrades. Exact-head four-job qualification, artifact verification and source-tree equality remain mandatory. GitHub Release creates/verifies the tag and assets before registry publication. Tag and confirmed dispatch remain recovery paths.
- Version stays 0.1.1; no successful GitHub Release exists yet. Exact-head CI and actual publication pending. Make Installed VSIX E2E required in the repository ruleset before merging. Trusted publisher setup is external.

## 0.1.1 — Marketplace README patch (2026-12-02)

- Owner ratified mandatory GitHub Releases alongside Marketplace and Open VSX for every authorized version. The new job reuses the attested VSIX and all six release files, verifies tag/main binding and remote bytes, and publishes a draft only after verification. Existing assets are never overwritten. Live publication remains pending.
- Quality 46973311987 detected screenshots named PNG containing actual JPEG bytes. All eight were renamed losslessly using the original Git blob IDs. README links now reference immutable JPEG URLs, and qualification checks their actual signatures and remote bytes. New exact-head CI pending.
- Owner reported broken screenshots in the installed Marketplace README for 0.1.0 and requested 0.1.1 automatic publication.
- Base PR #31 merged at `09afe26deeb95c3b2fe8a44cb22b4c6662a70ff7`; Quality 46969100488 and 46969089670 passed.
- All three public README variants now use immutable public HTTPS screenshot URLs; documentation links are absolute. UTF-8 BOM removed from the public guides and release acceptance JSON.
- Offline tests check image references and format signatures; installed qualification additionally downloads each public screenshot and compares its bytes against the local asset.
- Owner authorized this documentation-only patch for publication, not a new manual UI certification. Exact-head three-platform CI, installed VSIX E2E, final tree and artifact verification remain mandatory. Marketplace rendering and registry OIDC registration/publication are not yet verified.

## Release preparation — current owner request

- PR #31 exact head `ece11b4211046a942ba843dd539ae36feeb88e78`: both Quality runs
  [46966937539](https://github.com/Drako01/persistivo/actions/runs/46966937539) and
  [46966918772](https://github.com/Drako01/persistivo/actions/runs/46966918772) passed the three
  offline-core jobs but failed Installed VSIX E2E before host startup: Chromium's downloaded
  SUID helper was not root-owned with mode 4755. The Linux hosted runner now pre-downloads both
  pinned editors and configures/verifies only their chrome-sandbox helpers before qualification.
  No sandbox disable flag, test suppression or release authorization. Corrected exact-head CI pending.

- Initial new-branch macOS CI exposed `/var` to `/private/var` canonicality in the new release test.
  Canonicalize its temporary fixture root with realpath; do not relax exact-package path checks.
- PR #30 is merged at `0ea3ba90bd4983e2c6d3682e5319aeac0e6952da`; corrected Quality
  `46957079685` passed all three platforms. The older AutoMerge/CI blockers below are historical.
- Branch `feat/production-release-readiness`: owner requested production E2E, real README screenshots,
  a manual-upload VSIX and a dual-registry publish.yml matching the other extensions. No upload or tag.
- Manifest minimum is owner-selected VS Code 1.147.0; stable candidate 0.1.0. Official 1.147.0 and local
  1.149.0 installed-code tests PASS, including actual SQLite rehearsal/down/forward/backup/failure,
  denied approval/cancellation/cleanup/source preservation; SQLite versions 3.53.4 and 3.54.1 respectively.
- Normal installed UI PASS: physical Activity Bar click, configured analysis, Markdown export by keyboard,
  two exact approval digests, real SQLite rehearsal PASS/CLEANED/backup verified. Raw screenshots saved.
  Light/dark/high-contrast and approximately 207% editor zoom inspected. Human screen-reader review is separate.
- Fixed native-dialog focus theft: busy webview renders must not restore focus over native prompts;
  export cancellation preserves the reviewed result. Runtime invariant observations now have their own label.
- Publishing uses owner tags or confirmed dispatch, exact merged/tested tree, four green checks, qualified
  same-byte artifact, checksum and GitHub provenance, OIDC in marketplace/open-vsx. No main-merge publication.
  Registry trusted-publisher registrations are not present merely because workflow code exists.
- Technical lessons: use the existing `.pnpm-store` explicitly when adding tools from the escalated shell;
  real host test roots need the same Windows drive normalization as production. Smoke diagnostics include
  bounded synthetic stderr, since suppressing it hid an UNSAFE_ROOT test-fixture failure.
- README EN/es-AR/pt-BR, release instructions and validation report written; six changed documents pass
  Markdown quality check. New branch CI and final exact VSIX qualification remain to run.
- Final local gate: typecheck, format and coverage PASS; 844 tests, 842 passed, zero failed, two platform
  skips; core branches 90.17%. YAML parsed and five release provenance/artifact tests PASS.
- `release/acceptance.json` intentionally remains pending owner acceptance. No signed provenance or live
  registry publication is claimed before those authorized workflows run. Continue final checks and delivery.

## Current continuation — brand styling and delivery

- Published PR #30 at `8c4410657148c893f8d241682d378d8d88e0364e`. Quality run `46956341297`
  Windows job `143731646791` failed format check on 306 files. Local LF formatting passes; checkout
  had `core.autocrlf=true` and no attributes for TS/MJS/JSON. Fix: declare text LF at repository level,
  preserving binary autodetection and the existing exact-byte SQL fixture rule. Technical rule: a
  cross-platform format gate needs explicit checkout newline policy, not repeated formatter rewrites.
  Final correction CI pending; no failing check waived.
- Automatic approval review rejected enabling AutoMerge because full package gates remain pending.
  AutoMerge is NOT enabled; do not use CLI or another tool to bypass this rejection. Continue CI fixes
  and obtain explicit resolution of the acceptance boundary before retrying integration.
- Live Git refs and GitHub connector confirm main `6e0f467a25b2b136d0f1a52064f3efaf5fb425df`, PR #29
  merged and no open PR. Preserve current branch and all accumulated changes. Git/gh work through the
  escalated terminal; isolated Git network and gh credential failures are context-specific.
- Owner requested correction of missing extension styling. Root cause: panel used editor button colors
  everywhere and did not load brand tokens. Added `panel-brand.ts` with scoped styles, canonical inline
  symbol, forest header, mint navigation/actions, light accents and editor high-contrast/focus hooks.
  No new locale strings or weakened CSP. New tests verify brand color pairs, locale/CSP and theme hooks.
- Typecheck/format PASS. Full coverage before new styling: 834 tests, 832 PASS, zero FAIL, two skips;
  core 96.98% lines / 90.22% branches / 97.40% functions. Changed UI scope: 27 tests PASS.
  Benchmark PASS: median 394.22 ms / maximum 394.58 ms for 5 MiB / 100 files / 2000 statements.
- Real host initially failed with `bad option: --user-data-dir`: inherited Electron Node mode selected
  CLI behavior. Clear only the child's `ELECTRON_RUN_AS_NODE`, as the installed runner already does.
  Real Extension Host then PASS, exit 0; added process-boundary regression PASS. Technical rule:
  GUI smoke launches must clear inherited Electron Node mode without mutating the parent environment.
- Computer Use can now inspect the normal installed panel; observed Spanish central panel and brand
  issue. Keyboard action then rejected by automatic approval review due to usage limit, not executed.
  No alternate UI mechanism used. Corrected-style visual, physical click and accessibility NOT RUN.
- Docker read-only info confirms Linux daemon through escalation. Product server Docker adapters require
  an eligible trusted Linux host; Windows daemon reachability alone does not qualify those adapters.
- Repository rulesets require squash PR, resolved review threads, strict three-platform offline-core
  checks. AutoMerge authorized by owner. Required gates remain unchanged. Current-tree CI, final VSIX
  and publication state must be updated after execution. `PRODUCTION_GO=NO`.
- Corrected-code candidate `dist/persistivo-release-YnbulF/persistivo.vsix`: package/inspection PASS;
  isolated installed smoke PASS, 256 exact files and canonical manifest verified before/after loading.
  Hash `ae4683d365ab4d5ab763626e1c57b1c7297f052f9df00041da823aa4385d3be2`. This artifact predates this
  evidence paragraph. Record final delivery bytes outside packaged docs to avoid self-reference.
- Frozen offline install PASS. Nineteen tooling/brand/VSIX/reopen/cleanup tests PASS. Markdown fallback
  ran on all six changed documents; historical line-length, heading/list-spacing and HTML-link warnings
  remain outside the added continuation sections. No unrelated whole-document reformat performed.

## Resumed IDE session — verified host and installed candidate

- VSIX-test review correction: restored the shared `manifest` import. Publisher/dependency fixtures are
  now built outside `assert.throws`, which requires exact `Error: INVALID_VSIX` from the inspector.
  The strengthened test reproduced `manifest is not defined` before the import fix; all seven VSIX
  inspection tests now PASS. The prior generic-throw result did not qualify those two manifest cases.

- Reopen-helper review correction: `user` and `workspace` must be real canonical directories inside
  the validated profile, with links/junctions rejected. Root and destinations are rechecked immediately
  before spawning. Both linked-destination regressions failed before the fix and now pass; the canonical
  positive path remains valid. Sixteen focused reopen/VSIX/inventory tests PASS without launching an
  editor. The existing ZIP fixture was shared without changing the inspection assertions or gates.

- After explicit owner permission for Computer Use, the authorized profile `dist/persistivo-ui-8pRXpC`
  was safely reopened with `tools/vscode/reopen-installed.mjs` after verifying its installed bytes.
  The reopened window was returned as `Persistivo acceptance fixture`; `cua.getApp` again refused it
  with `Computer Use was not approved to use code`. No visual input, screenshots, security changes
  or publication occurred. Tool-level app approval remains required; written owner permission alone
  did not change it. The new reopen helper passed `node --check`; syntax/launch are not UX acceptance.

- Latest continuation: the previously pending preview command completed through the visible IDE runner.
  Normal-mode private profile: `dist/persistivo-ui-8pRXpC`; installed candidate matches 255 files.
  This opened an ordinary editor window, without development-extension flags. No visual or functional
  interaction with that normal-mode window is qualified yet.
- Computer Use selected the returned `Persistivo acceptance fixture` window but rejected inspection:
  `Computer Use was not approved to use code`. Do not retry control through another UI mechanism.
  The preview window may remain open; its data and settings belong only to the synthetic profile above.
- RF-01 follow-up: result-filter state now includes a session-salted project/configuration digest.
  Equal-shaped results from different scopes cannot restore the same search state; locale changes
  preserve the key. A new regression failed before the fix and now passes, including invalid-scope
  rejection and a real-file configuration-change check. No workspace paths are sent as filter keys.
- `pnpm build` and 19 focused host/navigation/source/cache tests PASS; five targeted tests reran after
  expanding assertions and also PASS. Prettier was applied only to affected source/tests and preview tool.
  Older coverage evidence is reused for unchanged core code; no new full-suite or visual PASS is claimed.

- Autonomous normal-mode acceptance attempt: rebuilt the corrected candidate with
  `pnpm package:candidate node_modules/@vscode/vsce/vsce 4.1.1`.
  Artifact `dist/persistivo-release-Sme5xe/persistivo.vsix`, SHA-256
  `d87d5381e51ba74b541b6c8872309426ec7ab493c625e8c10fb49d5ccbadecef`.
  Packaging/inspection PASS; installed/visual acceptance of this corrected artifact remains NOT RUN.
- Added operator tool `tools/vscode/preview-installed.mjs` to install an exact-digest candidate into
  a project-owned isolated profile and open a normal editor window without development-extension flags.
  `node --check tools/vscode/preview-installed.mjs` PASS. Runtime execution is unverified.
- Visible-terminal invocation of that tool did not return or create a visible test instance; the tool
  wait was terminated, not recorded as an execution failure or PASS. Last filesystem inventory showed
  no `dist/persistivo-ui-*` profile. Before retrying, inspect current windows and owned profiles because
  termination of the agent wait alone does not attest cancellation of the IDE's pending command.
  Exact pending command: `node tools/vscode/preview-installed.mjs CODE_EXE
dist/persistivo-release-Sme5xe/persistivo.vsix
d87d5381e51ba74b541b6c8872309426ec7ab493c625e8c10fb49d5ccbadecef`.
  `CODE_EXE` is the previously verified local VS Code executable. No background continuation promised.

- Review correction 1: PostgreSQL `sourceCapture` now shares the host's Windows drive-letter
  normalization via `project-path.ts`. A real-file Windows regression through the public capture command
  failed before the fix and now reaches the first DNS approval; denial stops before DNS/client execution.
  `pnpm build` and 15 focused host/source tests PASS. Prior packaged candidates predate this correction
  and do not qualify the corrected working tree; rebuild/install verification is required for delivery.

- Branch and base HEAD remain `feat/complete-product-experience-30` /
  `29772a3f90ca7fcb6d9e229b0681626e3a27d1c2`; accumulated corrections are uncommitted.
- GitHub access works through `ats-runner.run_in_terminal` (visible terminal, isolation `none`).
  The isolated `run` still returns HTTP 401; do not copy credentials or repeat login.
  Live PR listing returned no PR for this branch. Exact-head
  [Quality 46900574312](https://github.com/Drako01/persistivo/actions/runs/46900574312) is SUCCESS
  on Ubuntu, Windows and macOS, including the Linux PostgreSQL/MySQL/MariaDB integration steps.
  That CI qualifies the remote base, not these uncommitted corrections.
- Real host reproduction identified Windows URI drive-letter casing as the offline-analysis failure.
  The host now normalizes only the drive letter before adapter calls. Session identity, source hashes,
  symlink rejection and canonical filesystem checks remain enforced. The new real-file regression
  failed before the fix, then passed along with nine related host/source tests.
- `node tools/vscode/run-host-smoke.mjs` with the trusted local `Code.exe`, through the visible terminal:
  PASS central editor, singleton, close/reopen, Activity Bar container command, actual SQLite offline
  fixture analysis and three locale changes. No ACL change or disabled Electron sandbox was needed.
- Added pinned local development tool `@vscode/vsce@4.1.1`. Packaging supports its standard extensionless
  Node entry point, preserves exact reviewed Markdown bytes and writes under ignored `dist/`.
  README links to the SVG concept rather than embedding an image rejected by VSCE.
- Candidate command: `pnpm package:candidate node_modules/@vscode/vsce/vsce 4.1.1`.
  Artifact: `dist/persistivo-release-vwvOcO/persistivo.vsix`.
  SHA-256: `c55e9d7e903dbc3481a32057f726df36a8ac6055c1a2c5ba7e0e37b1bc15dcdb`.
  Adjacent inspection, build inventory, SHA256SUMS and packaged-file CycloneDX SBOM were generated.
  Exact build-to-artifact comparison matched 254 files. This candidate predates the documentation
  updates in this section; do not represent it as packaging the final working tree.
- Installed smoke PASS for that exact candidate, VS Code `Code.exe`, via visible terminal:
  `node tools/vscode/run-installed-smoke.mjs CODE_EXE VSIX SHA256`.
  It installed into a new private profile, verified 254 installed files and the canonical manifest,
  loaded the installed bytes in Extension Development Host, then verified them again.
  Windows installation/listing now invokes the editor's bundled CLI in Electron Node mode;
  missing/ambiguous/linked CLI paths fail closed. No shell or marketplace download is used.
- Final code suite before adding the independent CLI resolver tests:
  `pnpm test:coverage:gate` PASS, 826 tests / 824 passed / 0 failed / 2 platform-specific skipped;
  core lines 96.98%, branches 90.25%, functions 97.40%. Three additional CLI resolver tests PASS,
  covering ordinary/versioned installs, the macOS app-bundle path layout, ambiguous/missing CLI,
  symlink rejection and directory bounds. The macOS layout test ran on Windows; it does not qualify macOS.
  Passing checks from the previous session remain applicable outside the changed host/tooling scope.
- Remaining acceptance: physical Activity Bar click, manual Vivativo comparison, keyboard/screen reader,
  themes/zoom, normal installed usage, owner-host Docker, signed provenance and release authorization.
  Docker containers/services and system configuration were not started or modified. No PR, commit,
  push, merge, publication or Actions dispatch. `PRODUCTION_GO=NO`.
- Next: owner/manual acceptance and eligible owner-host Docker qualification; production release remains
  blocked by those gates. Use the visible runner for authenticated GitHub reads and real GUI tests.
  Historical credential/ACL blockers below are superseded for that execution context.
- Final-tree candidate qualification is recorded separately in `dist/candidate-qualification.json`
  after packaging and installed-byte verification, avoiding a self-referential artifact hash in its
  own packaged documentation. Earlier artifact hashes above remain historical evidence only.

## Previous IDE session — historical verification and blockers

- Active branch restored from `origin/feat/complete-product-experience-30` at
  `29772a3f90ca7fcb6d9e229b0681626e3a27d1c2`; the initial checkout was clean `main` at `6e0f467`.
  Changes below are uncommitted; historical checkpoints further down are not the current HEAD.
- Fixed the failing format gate with the configured Prettier across `packages`, `tests`, `package.json`
  and `tsconfig.json`. Added `pnpm format:check` to Quality without invoking GitHub Actions.
- Fixed both VS Code smoke runners so a locked temporary directory cannot replace the original failure.
  Cleanup emits a bounded residual error, does not retry deletion and cannot produce a successful exit.
  New focused tests cover successful cleanup, unsafe live-child preservation and locked files.
- Windows x64, Node `v24.22.1`, pnpm `10.11.0`: frozen install, typecheck, build (via coverage command)
  and format check PASS. After formatting, `pnpm test:coverage:gate`: 823 tests, 821 PASS, 0 FAIL,
  2 platform-specific SKIP; core lines 96.98%, branches 90.19%, functions 97.40%.
  `node --test tests/smoke-cleanup.test.mjs`: 2 additional PASS, 0 FAIL.
  These are working-tree results, not exact-commit CI qualification.
- `gh pr view 30 --json state,headRefName,headRefOid,baseRefName,statusCheckRollup` returned
  HTTP 401 (authentication required). Current PR and CI conclusions remain unverified.
- Real host attempted with
  `node tools/vscode/run-host-smoke.mjs "C:\Programacion\Visual Studio Code\Microsoft VS Code\Code.exe"`.
  Electron failed before extension activation: the installation's `661626d0e7` directory ACL grants
  an AppContainer SID without `ALL APPLICATION PACKAGES`. No system ACL was changed and no sandbox
  was disabled. Cleanup then hit EBUSY in Crashpad; the new helper prevents this secondary failure
  from masking the original one. The updated smoke was not retried against the unchanged ACL.
- Possible temporary residual from the failed attempt: `%TEMP%/persistivo-vscode-ovAkzP`.
  No broad cleanup or unrelated process termination was attempted.
- Still pending: authenticated exact-head CI, real Extension Host and installed VSIX, owner-host Docker,
  physical Activity Bar click and visual/accessibility acceptance. No package PR, push, merge,
  release, publication or automation was performed. `PRODUCTION_GO=NO`.
- Final local checks: both smoke runners pass `node --check`; their formatting and the project format
  gate pass; `git diff --check` passes. The IDE-created `.pnpm-store/` is ignored.
  Markdown lint was attempted with the skill fallback but refused by IDE policy (`path-outside-project`);
  no fallback script was copied into the project to bypass that denial. Markdown lint remains pending.
- Next: restore GitHub access and repair the VS Code installation ACL outside this project; rerun the
  documented host command, then complete the remaining acceptance gates. Do not repeat passing local
  checks unless affected code changes. The owner's latest mandate authorizes later packages once
  their prerequisites are met; older prohibitions below are historical context only.

Active branch: `feat/complete-product-experience-30`. Previous PR #29 merged. Code checkpoint: `1b4da59e61b832c23be657fd20b6dcce0deb0c7c`. Resolve latest ref and required checks, preserve all accumulated changes. No draft/partial PR, no publication.

## Complete Product Experience — consolidated implementation checkpoint

Code checkpoint: `1b4da59e61b832c23be657fd20b6dcce0deb0c7c`. Branch `feat/complete-product-experience-30`. The owner requested consolidated validation after implementation rather than per-increment validation.

- Project-bound nine-section result navigation, search, keyboard focus restoration, editor-edit invalidation, explicit environment and next-action labels; no sidebar dashboard.
- Four-engine onboarding, exact config binding and conflict detection; reviewed create-only configuration, configured-project command, project picker, language preference, offline SecretStorage management and hash-bound archive removal.
- PostgreSQL catalog and drift components, imported/live read-only catalog projection; relational and framework dependency graphs with accessible table alternative; static risk totals and exact SQL source navigation, including framework exports; migration baseline differences and ledger review.
- Runtime phase and checkpoint progress, cancellation exclusion and residual notice; plans, synthetic integrity checks, recovery snapshots, journal/history drilldown, comparison and native evidence formats. All display-summary exports remain release INCONCLUSIVE and non-executable.
- Tests for domain projection, project configuration, native source capabilities, history, credential scope, host flows, client syntax and view isolation. Real host and installed harnesses now create an isolated SQLite fixture and invoke actual offline analysis through the public command. Workspace trust is disabled only in the temporary smoke-test instance; production Workspace Trust checks remain unchanged.

Validation commands: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage:gate`, `pnpm test:benchmark`; required Quality matrix and existing engine harnesses. Previous complete baseline [Quality 46891382913](https://github.com/Drako01/persistivo/actions/runs/46891382913) at `0fbd88910b9806f6314b8b8a424296915a8f745c` passed all three platforms. Subsequent candidate typecheck failure was a widened history discriminator; fixed at `c88e72cf125b90e5a76f4047bf03817b7012d7ea`. Final code run [Quality 46898516020](https://github.com/Drako01/persistivo/actions/runs/46898516020) was in progress at checkpoint; not claimed PASS. Documentation successor must pass required CI as well. Owner-local real Extension Host/installed VSIX, Docker and visual/accessibility acceptance remain NOT RUN. Do not certify 100% functional acceptance or production readiness without evidence. PRODUCTION_GO=NO. No package #31 or scheduled automation.

## Next action

Consolidate the final Quality results, fix any actual failures, complete the functional acceptance matrix and document any genuinely missing implementation separately from owner-local verification. Open the package PR only under the owner's full-scope delivery rule. No next package.

<details><summary>Previous package checkpoint (historical)</summary>

# Persistivo — continuidad operativa

Updated: 2026-12-02 UTC. Package 2/5: Multi-Engine Architecture (PR #29).

## Git and owner gate

- Branch: `feat/multi-engine-architecture-29`. Code checkpoint before this documentation update: `6ce9c220d3c9b9cab593516fbe8412a62f981aed`. Resolve current HEAD from GitHub; do not treat this checkpoint as a mutable branch reference.
- Base PR #28 merged; preserve all PostgreSQL functionality. No PR #29 opened yet. Open only when A–J implementation and required CI are complete. AutoMerge only with protected integration and owner conditions; no bypass. Do not begin packages 3–5, publish, or schedule automation.
- No claim of production readiness. `PRODUCTION_GO=NO`.

## Implemented

- Separate MySQL 8.4, MariaDB 11.4, SQLite 3.x restricted dialect inspectors and capability profiles; PostgreSQL original runtime unchanged. Common four-engine operational registry preserving the native PostgreSQL contracts, exact engine binding and typed operational registry. Source span, destructive/implicit-commit risks, dependency and engine-bound policy/ledger/framework review.
- MySQL and MariaDB: real InnoDB isolated disposable two-target containers, pinned image digest and exact version check, strict SQL modes, charset/collations, restricted runtime user, identity/daemon/network/resource verification, DDL implicit commits, persistent DML groups with savepoints and verified rollback, explicit down/forward, logical backup and independent restore, per-statement durable journal.
- SQLite: canonical read-only source inspection, owned synthetic origin/destination identities, transactional DDL/DML, bounded PRAGMA, foreign keys, WAL/checkpoint and native independent backup, rollback, table rebuild primitives, exact data/schema hashes.
- Metadata-only server TLS connector: numeric IP pinned, DNS and connection approvals separate, CA/client digest, read-only transaction, restricted grants, catalog/constraints/indices/FKs and redacted normalized snapshots. SQLite source WAL/sidecars are fail-closed (owned WAL is supported).
- Per-project engine-scoped configuration, metadata schema drift, FK graph, framework SQL export/ledger, risk waivers, journals, evidence JSON/Markdown/JUnit, history, comparison and local fail-closed release gate.
- Private host ownership receipts and fresh cleanup approval; never use imported journal alone or replay uncertain SQL. Linux server and POSIX SQLite recovery; Windows immediate cleanup, interrupted cleanup blocked until host ownership can be verified.
- CLI and central panel actions with safe actionable errors in EN/es-AR/pt-BR without changing PostgreSQL actions. SecretStorage opt-in for external metadata source credentials.

## Evidence and remaining gates

- [Quality 46794700686](https://github.com/Drako01/persistivo/actions/runs/46794700686), exact code SHA `16403671f69c4f9c096d01e8e9c94f8045b27d75`: SUCCESS on Ubuntu, macOS, Windows. Ubuntu 776 passed, 0 failed, 0 skipped; Core lines 97.65%, branches 90.03%, functions 97.39%. Frozen install, typecheck, build, tests, coverage gate, benchmark and real PostgreSQL/MySQL/MariaDB harnesses passed. Native SQLite tests ran in the matrix. Real MySQL 8.4.4 and MariaDB 11.4.5 TLS metadata-only tests passed with pinned IP/CA/client, least privilege and denial checks. [Quality 46794300093](https://github.com/Drako01/persistivo/actions/runs/46794300093) also succeeded with real server disconnection, no replay and owned cleanup.
- Code checkpoint `6ce9c220d3c9b9cab593516fbe8412a62f981aed`: [Quality 46795096928](https://github.com/Drako01/persistivo/actions/runs/46795096928). This is the final expanded code qualification (including native lock contention and localized failure taxonomy). Consult the actual run conclusion; do not infer PASS from its existence. The documentation-only successor must also satisfy the required matrix before integration.
- Prior PostgreSQL PR #28 baseline: [Quality 46775512653](https://github.com/Drako01/persistivo/actions/runs/46775512653).
- Real image digests: MySQL 8.4.4 sha256:23818b7d7de427096ab1427b2e3d9d5e14a5b933f9a4431a482d6414bc879091; MariaDB 11.4.5 sha256:49117dcc565cf51aa57ac5fca59ab31213402ff0eae6ffc13c46a37b938f7e4b. SQLite native 3.49.1 on Node 22.16. PostgreSQL 16.16.
- Incident corrections: WAL residuals fixed by native checkpoint and journal mode transition; MySQL native client version option compatibility fixed with isolated environment; unknown transport failure remains INCONCLUSIVE, not a confirmed SQL rejection. No threshold was reduced.
- [Multi-engine acceptance matrix](MULTI_ENGINE_QUALIFICATION.md) links code, real harnesses and explicit unsupported boundaries. Scope is the restricted, owned, synthetic runtime; no arbitrary SQL, unverified source writes, unknown file removal or automatic replay. SQLite host cgroup/RAM limits are not claimed; native work is bounded by typed fixture limits, file size, statement count and timeouts, with cancellation between native statements. Windows interrupted ownership recovery stays blocked.
- Owner-only gates remain NOT RUN: actual owner-host Docker configuration, actual VS Code Extension Host interaction and installed VSIX. No production readiness or release certification follows from CI; PRODUCTION_GO=NO.

## Exact next action

Verify final code run and documentation HEAD required checks; fix only actual regressions before opening the single PR #29. Inspect main protection and enable AutoMerge only through supported protected integration. Do not bypass, publish or start #30.

</details>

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

### WSL Docker Desktop compatibility checkpoint (2026-12-03)

- Owner evidence at 60076246bc36b9a4f6653b17e69c2e505490fe57: Windows validation/installed VSIX PASS; WSL Ubuntu 26.04 offline quality, coverage, benchmark, SQLite 3.49.1 and PostgreSQL 16.16 real PASS. MySQL 8.4.4 BLOCKED before provisioning, MariaDB and Linux VSIX NOT_RUN. All daemon policy checks passed; /usr/bin/docker was a root-owned Desktop symlink to a mode 0775 file on a read-only ISO9660 mount, rejected by LOCAL_DOCKER_UNVERIFIED.
- Candidate commits 3e90996, 89fb7e0, 44ba5ac: fixed-path administrator-installed regular Docker CLI copy for the exact Desktop integration link; strict file and ancestor permissions, canonical identity, revalidation before commands/sessions; fixed local socket and daemon/container isolation retained. No automatic execution of shared-mount binaries or arbitrary symlinks. Five regression tests added. Setup and Ubuntu 26.04/NVM notes in docs/tests/LINUX-WSL.md.
- New SHA qualification NOT_RUN; do not promote prior SHA evidence. Direct checkout still blocked by DNS in assistant environment. Owner to install trusted CLI copy, run targeted tests, and qualify exact new SHA on Windows and Linux. No version bump, PR, merge, publication or M2 completion claim.

### WSL — owner evidence and TLS readiness correction (2026-12-03)

SHA 69f791214b6bbf72c469f6b483deb2085b737127: owner confirmed root-owned Docker CLI 0755 and byte comparison, TypeScript/build, Docker regression 5/5 PASS, daemon 7/7 and Docker Desktop preflight PASS. MySQL 8.4.4 owned rehearsal PASS (all four stages, independent backup restore, cleanup and expected negative cases of transactional rollback and implicit-commit partial effects). Native client 8.4.13 installed. Separate TLS fixture failed with ERROR 2002 after socket readiness; MariaDB and Linux installed VSIX NOT_RUN. Do not claim complete engine matrix or release readiness.

Candidate commits 487b0cb, df46cb7, 26ee5ee: bounded readiness probe rejects temporary socket-only bootstrap instances, requires final server networking and exact port, redacts fixture credentials in subprocess errors, adds four tests. This addresses a probable startup race, not yet confirmed by actual engines. Owner to validate targeted TLS and then complete matrix/qualification on final SHA. Updated docs/tests/LINUX-WSL.md with evidence and retry procedure. No version bump, PR, merge or publication. New SHA tests NOT_RUN in assistant environment; M2_IMPLEMENTATION_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

### WSL — MySQL TLS evidence (2026-12-03)

Owner evidence for a2829112532e42f3f91f9441c7c2803d89e0da05: TypeScript/build PASS, Docker/readiness regressions 9/9 PASS, MySQL 8.4.4 final-server readiness, native M2 semantics and real TLS metadata capture PASS; pinned IP/CA/client, least privileges, denied approval and digest mismatch exercised. Image sha256:23818b7d7de427096ab1427b2e3d9d5e14a5b933f9a4431a482d6414bc879091, client 8.4.13-0ubuntu0.26.04.2. ERROR 2002 not reproduced after readiness fix. MySQL rehearsal PASS remains evidence of 69f7912 only. MariaDB rehearsal/TLS, Linux Installed VSIX, full new-SHA qualification and M2 closure remain pending. Documented selective MariaDB retry; no version bump, PR, merge or publication. M2_IMPLEMENTATION_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

### WSL — MariaDB and four-engine historical evidence (2026-12-03)

Owner evidence for a2829112532e42f3f91f9441c7c2803d89e0da05: MariaDB 11.4.5 build/rehearsal/TLS PASS; all four stages, independent backup restore, journal persistence, exact cleanup, negative transactional rollback and implicit-commit partial effects observed as expected. Native M2 constraints/precision/index semantics and real metadata capture with pinned IP/CA/client, least privileges, denied approval and digest mismatch PASS. Image sha256:49117dcc565cf51aa57ac5fca59ab31213402ff0eae6ffc13c46a37b938f7e4b; client 11.8.6-MariaDB (Ubuntu 1:11.8.6-5ubuntu0.1). Client package replacement observed. Clean tree and same SHA confirmed by final harness checks. Docker Desktop and final-server readiness fixes now exercised successfully across both server families; four engines have favorable historical evidence (6007624, 69f7912, a282911), NOT a single-SHA full matrix. Next diagnostic gate: Linux Installed VSIX 1.147.0/1.149.0. Final M2 requirements reconciliation and exact-candidate Windows/Linux/CI qualification remain pending. Documentation-only commits, no version bump, PR, merge or publication. M2_IMPLEMENTATION_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

### WSL — installed VSIX qualification evidence (2026-12-03)

Owner evidence for a2829112532e42f3f91f9441c7c2803d89e0da05: Linux Installed VSIX E2E and artifact integrity PASS. persistivo-0.1.1.vsix SHA256 521d116c28a8f9d2197df24017fa072fcab3671d07ad702305b98ce500a04711. VS Code 1.147.0 (Node 24.22.1, SQLite 3.53.4) and 1.149.0 (Node 24.22.3, SQLite 3.54.1), sandbox checks PASS, 279 verified installed files per host, manifestMatched true, hostSmoke PASS, runtime/backupRestore/downForward/denial/failure/cancellation/cleanup PASS and sourcePreserved true. SHA256SUMS verified, unchanged clean source SHA. Scope excludes physical clicks, visual UX and server Docker qualification; release INCONCLUSIVE and publicationAuthorized false. Local infrastructure now has successful historical Windows/WSL evidence, all four real engines, and installed VSIX on both OSes; evidence spans multiple SHAs and is not complete release qualification. Next: implement/reconcile remaining RF-07–15/M2.G, freeze 0.2.0 candidate only after code closure, then qualify exact SHA on Windows, Linux and required CI. Documentation only; no PR, version bump, merge or publication. M2_IMPLEMENTATION_COMPLETE=NO; M2_CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.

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

### M2 — evidencia local y candidato 0.2.0 (2026-12-03)

Rama `feat/m2-static-intelligence-020`. Evidencia del owner sobre `44f12e5a6f1cfea7a18a3128758b211740179691` (manifest 0.1.1), no sobre el nuevo candidato:

- Windows x64, Node 24.22.3: formato corregido y publicado por el owner, diff check, typecheck, build, suite y coverage PASS. 991 tests: 989 PASS, 0 FAIL, 2 SKIP de plataforma (terminación SQLite y receipt POSIX); cobertura core 97.50% líneas, 92.09% ramas, 97.05% funciones; benchmark mediana 355.76 ms, máximo 361.58 ms, objetivo 5000 ms. Matriz 4 motores x 7 frameworks: 28/28 PASS. Installed VSIX Windows de este SHA no acreditado.
- Ubuntu 26.04/WSL 2, Node 22.16.0 y pnpm 10.11.0: LINUX_QUALITY=PASS, LINUX_COVERAGE=PASS, LINUX_BENCHMARK=PASS y LINUX_ENGINE_MATRIX=PASS (PostgreSQL 16.x, SQLite 3.49.1, MySQL 8.4.4 y MariaDB 11.4.5, rehearsals y TLS nativos). Sustitución secuencial de clientes APT esperada. Evidencia recibida como salida de terminal del owner.
- Installed VSIX Linux del mismo SHA: persistivo-0.1.1.vsix, SHA256 `eb7c9ed5bb2c34548e5095953bedeacbed870726022875d781de29554230eb92`, 281 archivos verificados por host, manifestMatched true, 1.147.0 y 1.149.0; runtime/backupRestore/downForward/denial/failure/cancellation/cleanup PASS, sourcePreserved true. Alcance: lifecycle central, análisis offline y SQLite sintético. Release INCONCLUSIVE/publicationAuthorized false. No acredita clic físico ni calificación visual nueva.

Cambios posteriores: `f04ecee3d66438cdfdeabe29cc6ff719a1f6f346` integra policy opcional en configuración v2 de directorio, scope semántico independiente del nombre de policy, evita colisiones de entradas y agrega ledgerDetails redactado. `f27b75648b3a7a4dc0a960de66688dbafb284f8f` agrega tablas por ordinal, discontinuidades y estados nativos en panel, comparabilidad integrada exige fingerprint y proyección de drift PostgreSQL común con CLI. `314989bb3fed6b93f3b39bba54e4b82d11457bf8` amplía regresiones de UI/CLI. La política v2 de directorio anterior a 0.2.0 usaba hash de config cruda: regenerar baseline scoped antes de aceptar excepciones en el candidato. V1 conserva su binding anterior. No se habilita ejecución SQL.

Se prepara 0.2.0 como candidato, acceptance.status=pending. RF-07–15 y M2.G tienen código y pruebas integrados para los contratos acotados documentados. La aceptación exhaustiva y ausencia de regresiones del candidato no están acreditadas; no afirmar PASS integral. El formato, typecheck, nuevas pruebas, matriz, host/VSIX exactos, revisión humana y CI del nuevo candidato están pendientes. Checkout asistente bloqueado por DNS, pnpm ausente; planes F: inaccesibles, copias versionadas preservadas. No abrir PR antes de calificación del owner, no merge ni publicar ni cambiar permisos.

```ini
VERSION_TARGET=0.2.0
RELEASE_CANDIDATE_READY_FOR_QUALIFICATION=YES
M2_CODE_ACCEPTANCE=NOT_RUN
QUALIFICATION_GO=NO
PRODUCTION_GO=NO
PUBLICATION_AUTHORIZED=NO
PR_CREATED=NO
```

## 0.2.0 — release acceptance repair (2026-12-03)

PR #35 merged at `e7bafd410840011c997dbd5844ecf9da3ee6fb8b`; exact PR head
`24383d8919779bbd93c3ed93c4a9f3e3b0166af9`. [Quality 47193820347](https://github.com/Drako01/persistivo/actions/runs/47193820347)
completed successfully: offline-core Ubuntu, Windows and macOS and Installed VSIX E2E all
SUCCESS; one unexpired persistivo-verified-vsix artifact confirmed. [Publish 47195039167](https://github.com/Drako01/persistivo/actions/runs/47195039167)
failed at authorize because acceptance.status remained pending. The GitHub Release v0.2.0
was absent when checked. No publication is claimed.

Owner explicitly requested correction and a new PR. Set release acceptance for version
0.2.0 to qualified based on the owner authorization and the successful prior PR qualification;
this is release metadata, not a new manual visual certification or global PRODUCTION_GO.
The corrective PR must independently pass all four exact-head Quality jobs and produce its
own verified VSIX. Local Windows/WSL evidence recorded earlier belongs to its original SHA.
No application runtime code, manifest version, security gate or screenshot bytes changed.

The same shared metadata validator now runs before merge in the existing required
offline-core jobs on pull requests. Pending acceptance, inconsistent manifest or missing
finalized changelog prevent Quality success. The publication workflow still requires the
exact merged tree, required green jobs and unexpired verified artifact. No bypass.

After the corrective PR is merged with green checks, use the existing manual recovery
workflow on main: confirmation PUBLISH_PERSISTIVO, version 0.2.0, registries both.
Ordinary same-version merges intentionally skip automatic publication. Do not rerun the
failed workflow on the old SHA, bump to 0.2.1 or overwrite an existing release artifact.
Corrective PR CI, exact artifact, publication and registry receipts remain pending at this
checkpoint. The full product and manual UX acceptance remain independently tracked.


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


### Continuidad de implementación 1.0.0 — 615056e

RF-41/43: preview y publicación create-only de manifiestos up/down explícitos con hashes revisados, aprobación ligada al contenido y rechazo de selección obsoleta, desde CLI y Control Center. RF-45/46: trazas de statements persistidas, cancelación observada, revisión vinculada de ambos journals de restauración independiente, progreso con vocabulario cerrado. RF-47/48: comparación cross-environment exclusivamente de las versiones actuales, incompatibilidad explícita y rechazo de versión actual ambigua; historia retenida. M8: preparación de aceptación local ligada a SHA y artefacto 0.5.0, upgrade instalado y contratos nativos exactos. Nuevos tests escritos, NOT_RUN; no se trasladan resultados históricos. Se mantiene la única rama, sin PR ni release intermedios. La calificación se reserva al owner y no se solicita validación parcial. CODE_COMPLETE=NO hasta reconciliación completa; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.


### Implementación acumulativa 1.0.0 — código c0267ae

RF-41/43: fases Flyway repeatable incluidas sin inferir down, ledger nativo de reruns y selección vinculada; RF-45/46: historial M9 paginado y revisión de journal, riesgos de transición de validators e índices MongoDB, proyecciones de aprobación/entorno. RF-47/48: clasificación de regresiones por cobertura, dependencias desconocidas e impacto. M8: aceptación verifica hashes exactos de los siete consumidores y evidencia TLS M9. Se incorporan regresiones; validación local reservada al owner, NOT_RUN. No se altera el alcance de salida, no se certifica CODE_COMPLETE ni se solicita validación intermedia. Sin PR ni release parcial.

### RF-48/RF-50 candidate correction

Baseline `d3035e1eb226614ea0d39c33238731b2d34bd0a5`. Corrected asymmetric absence classification for catalog objects and findings, and prevented an initialized MCP session from silently rebinding to a replacement workspace; added targeted regression tests. Direct git checkout DNS unavailable. Tests/build NOT_RUN for this change. Remaining: full M6–M10 requirement-to-code reconciliation, integrated regression/UX and parity gaps, formatting/typecheck and exact candidate qualification; no individual milestone certified complete. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO; PUBLICATION_AUTHORIZED=NO. No PR or release.

### RF-45/RF-46 runtime and journal correction

Baseline `331d425dbb89a39762c7632fbf9340b8726cfc1c`. Implemented pre-destination archive validation against origin report, zeroization on failed/duplicate capture, strict enum validation in journal, cancellation checkpoints and changed readability detection for history. Targeted tests added, NOT_RUN. No PR or release; code and qualification gates remain NO.

### M6/M7/M10 approval and persistence correction

Baseline `2d926898bb1e1b99e827b372c9664afb34698400`. Implemented workspace identity binding and revalidation for framework-phase and enterprise portfolio approvals, reused root guards for publication and certificate rechecks, Linux directory fsync. Regression cases cover copy/replacement replay and stale inputs. Code and qualification gates remain NO; execution NOT_RUN. No PR or release.

### M8 release-gate correction

Baseline `5e35b9f98c471f2e7bb9d7cdc9af0764cfae72ed`. Added pre-merge reviewed-ancestor and allowed-diff validation, strict v1 receipt shape, and offline/relational matrix evidence markers. No acceptance changes, no new CI job, no PR or publication. Regression tests written; exact-head checks NOT_RUN. CODE_COMPLETE=NO.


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

### Workspace publication binding

Runtime append-only publication accepts the original root guard and verifies temporary contents before linking; M9 uses it. Config publication checks its exact temp identity and bytes again after asynchronous input confirmation. New regression exercises tampering and replaced workspaces. Exact-head NOT_RUN; no release authorization.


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


### RF-45.2 — bounded static savepoint review

The SQL Server batch and framework reviewers distinguish explicit savepoints and partial rollback from full rollback, with case-sensitive digest identities, scope isolation, conservative handling of duplicate/unknown names and rollback-invalidated later savepoints. UI exposes bounded redacted observations in all existing locales. This is static review only; no runtime authority. Regression written; owner execution NOT_RUN. No release or PR.


### RF-43 / RNF-11 — onboarding source and workspace binding

The project setup menu now routes to the existing source configuration, credential management and engine capability operations as well as framework workflows. SQL Server and MongoDB fixture onboarding offers all three supported synthetic scenarios. Directory review retains its original workspace and verifies source inventory before publishing; source-profile and credential prompts retain the original workspace identity. Added adversarial onboarding tests. Exact new HEAD validation remains pending; prior Windows PASS belongs to 0aa66bf only. No acceptance or release change.

### RF-45.2 / RF-46.2 — conservative grammar and nested schema review

Typed SQL Server declarations now reject ambiguous identifier and constraint forms. MongoDB nested array items retain typed observations without claiming multikey dependencies; invalid bounds remain partial. Regression tests written, new HEAD NOT_RUN. No scope or authority reduction; no PR or release.

### RF-39/43 — six-engine synthetic demo publication

A deterministic demo generator builds the existing PostgreSQL workspace, relational typed-plan, SQL Server or MongoDB fixture contracts, with positive and missing-backfill scenarios. CLI and the localized onboarding menu share an exact workspace-bound preview/create-only adapter. No server startup, network, credentials or runtime consent is implied. Publication never overwrites a directory; interrupted creation retains its new folder for manual inspection; any receipt must be verified against the original fixture inventory and bytes before use. Added planner and UI regression cases. New HEAD validation pending.

### RF-47–49 / RNF-11 — enterprise policy publication parity

Shared CLI/UI exact-byte and workspace-bound policy preview/publication; create-only output, adversarial replay tests, localized policy metrics and visible portfolio creation status. New HEAD validation pending; no release approval.

### RF-39/43, RNF-11, M8 — demo integrity and candidate documentation

Demo verification reconstructs the expected recipe and checks exact file inventory, contents, original workspace identity and receipt. CLI demo-verify is read-only; it returns INCONCLUSIVE for release and cannot authorize a runtime. Historical Windows evidence for `0aa66bfb8acd83ffb4557d71317fc44cc9129bef`: 1259 PASS / 7 SKIP / 0 FAIL, SQLite real and upgrade PASS; this is not a qualification of the newer HEAD. WSL, native consumer matrix and visual/operator acceptance remain pending. New tests written but not executed. No release acceptance modification.

### M7 / RNF-08, RNF-11 — exact-result focus and filters

Webview saved focus and filters are bound to an exact host-rendered result digest, not table dimensions. Changed results cannot restore stale source/run row focus; fallback is the operation status landmark. New demo inventory and receipt mismatches use the existing localized stale diagnostics. Regression written, not executed. Human WCAG review remains independent.

### RF-39/43/45.4/46.4 — selected fixture review

Recognize default typed synthetic plans for MySQL, MariaDB, SQLite, SQL Server and MongoDB in the selected project. Mixed configurations fail closed instead of silently picking an engine. CLI project-selected and project-selected-review and editor share exact source-bound read-only review; selected configuration is checked before and after, with the original workspace guard. Tests cover all five fixture engines, changed bytes and conflicts. New HEAD NOT_RUN; no authority or release changes.

### RF-39/43 — offline source profile CLI parity

Shared M9 profile preparation is used by the editor and the new source-profile-preview/publish commands. Strict draft schema rejects credentials, binds exact draft bytes, workspace identity, certificate and normalized profile, then creates only the reviewed profile. CLI preview is redacted, no DNS or connection; actual capture remains separately authorized. Regression cases cover four successful engine profile preparations, SQL Server certificate/IP mismatch, altered input/certificate and duplicate publication. Tests NOT_RUN.

### RF-43/44 / M7–M8 — selected PostgreSQL plan and installed lifecycle

Selected legacy PostgreSQL projects with integrity declarations route to the workspace planner rather than the incompatible static-only schema. The editor retains the initial workspace identity through selection and review. Installed smoke now exercises all twelve demo variants, selected-project review and exact policy publication from installed code, and v1 qualification requires their receipts. No release authority; tests NOT_RUN.

### RF-50 / RNF-11 — Harness startup and enterprise review identity

Explicit standalone Node selection in Electron host, optional trusted absolute Node path in CLI, generated MCP configuration binds workspace identity at process startup. Prior direct MCP invocation remains compatible. Enterprise review retains the workspace selected before its file prompts. Added process-level replacement regression; NOT_RUN. No provider invocation or permission escalation.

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
