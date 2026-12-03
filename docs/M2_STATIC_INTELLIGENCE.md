# PostgreSQL static intelligence candidate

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
