# Persistivo — alcance integral

Estado: propuesta fundacional, sin implementación. Autor: Alejandro Daniel Di Stefano / ArmoTuSitio. Fecha: 2026-11-30.

## Visión

Convertir la evolución de esquemas y datos en un proceso verificable antes de integrar o desplegar. Persistivo analiza cambios, ensaya migraciones y recuperación sobre recursos descartables propios, compara evidencia y explicita incertidumbres. Lema: **Change the schema. Preserve the data.**

Usuarios: Backend/Full Stack que escriben migraciones; DBA que revisan impacto y políticas; QA/SDET que verifican invariantes; Tech Leads/DevOps que necesitan gates reproducibles. Problema: SQL válido no implica que preserve datos, respete dependencias o sea recuperable. Job to be done: saber qué cambió, qué riesgo está sustentado y qué comprobaciones se ejecutaron antes de aprobar un cambio.

## Posicionamiento y límites

No desarrollar otro cliente SQL generalista, ORM, ejecutor de despliegue, monitor DBA, gestor Docker ni backup de producción. Vivativo gestiona servicios; Noditrivo analiza impacto estático general; Contractivo verifica contratos de APIs; Persistivo profundiza en evolución del almacenamiento y recuperación. Herramientas de migración existentes serán fuentes/adaptadores, no competidores a reimplementar. Sin dependencia de IA; no inferir invariantes no declarados.

## Alcance funcional

46 requisitos, inicialmente pendientes. Aceptación detallada y roadmap derivados de los IDs; cambios requieren ADR.

| ID    | Capacidad                    | Resultado exigido                                                                                                                                        | Hito |
| ----- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| RF-01 | Workspace isolation          | Select a root/subproject, invalidate plans on switch, isolate history.                                                                                   | M1   |
| RF-02 | Migration discovery          | Recognize explicit SQL directories and configured migration tools; list ordered files, exact hashes, gaps and duplicates.                                | M1   |
| RF-03 | Engine capabilities          | Identify dialect/version from declared configuration or approved probe; unsupported features stay unknown.                                               | M1   |
| RF-04 | SQL inspection               | Parse statements with dialect-aware locations; flag unsupported constructs, never split on semicolons naively.                                           | M1   |
| RF-05 | Schema snapshot              | Normalize catalog objects with provenance, namespace, columns, constraints, indexes and supported metadata.                                              | M1   |
| RF-06 | Control Center               | One Activity Bar click opens/reveals central WebviewPanel, never sidebar; Vivativo benchmark.                                                            | M1   |
| RF-07 | Destructive DDL              | Identify DROP, TRUNCATE, column removal and destructive transformations; distinguish static inference from observed effect.                              | M2   |
| RF-08 | Type and nullability changes | Identify narrowing, conversion, NOT NULL, defaults and validation requirements.                                                                          | M2   |
| RF-09 | Constraint changes           | Identify PK/FK/unique/check changes, referential actions and validation gaps.                                                                            | M2   |
| RF-10 | Index and lock risks         | Explain likely blocking/rewrite risk per engine/version; unknown when insufficient evidence.                                                             | M2   |
| RF-11 | Data migrations              | Detect broad UPDATE/DELETE, backfills, unsafe assumptions and irreversible steps, without executing.                                                     | M2   |
| RF-12 | Schema drift                 | Compare expected and observed snapshots by object identity, dialect and scope; no silent normalization of semantic differences.                          | M2   |
| RF-13 | Migration ledger             | Read approved ledger metadata; detect missing, duplicate, reordered, checksum-changed or unapplied migrations; never edit ledger.                        | M2   |
| RF-14 | Dependencies and ordering    | Build evidence-backed object dependency and migration graph; detect cycles and unresolved links.                                                         | M2   |
| RF-15 | Risk policy                  | Versioned rules, severity, rationale, source span and explicit waivers with reason/expiry; no numeric certainty score.                                   | M2   |
| RF-16 | Environment classification   | Default offline; read-only source optional; execution restricted to tool-owned disposable target.                                                        | M3   |
| RF-17 | Disposable provisioning      | Provision uniquely labeled local container or owned SQLite copy, isolated network, limits and cleanup manifest.                                          | M3   |
| RF-18 | Plan and approval            | Show exact statements, ordered files, tool versions, target identity, limits and cleanup; bind approval to immutable plan digest.                        | M3   |
| RF-19 | Synthetic fixtures           | Seed deterministic test data with edge cases and expected invariants; never copy live rows implicitly.                                                   | M3   |
| RF-20 | Migration runner             | Execute reviewed SQL in engine-specific sequence; journal per statement, stop on failure; handle nontransactional DDL.                                   | M3   |
| RF-21 | Pre/post snapshots           | Capture supported catalog and invariant observations before and after apply.                                                                             | M3   |
| RF-22 | Cancellation and cleanup     | Abort own operations, preserve partial outcome, only remove owned resources; show residual resources.                                                    | M3   |
| RF-23 | Rehearsal recovery           | Persist minimal run journal, identify interrupted or stale runs, offer explicit safe cleanup.                                                            | M3   |
| RF-24 | Invariant DSL                | Typed declarative checks of counts, nulls, uniqueness, FK integrity, ranges and aggregate reconciliation.                                                | M4   |
| RF-25 | Data preservation            | Compare synthetic fixture IDs, row counts and selected checksums/values according to explicit invariants.                                                | M4   |
| RF-26 | Backfill verification        | Measure completion, remaining nulls, duplicate and out-of-range counts on fixture.                                                                       | M4   |
| RF-27 | Rollback rehearsal           | Execute authored down migration only in disposable target; compare schema/data and state before/after.                                                   | M4   |
| RF-28 | Backup restore rehearsal     | Create and restore backup of disposable fixture into second owned target; verify integrity and report limitations.                                       | M4   |
| RF-29 | Forward recovery             | Rehearse explicitly authored compensating migration on disposable target; never invent a rollback.                                                       | M4   |
| RF-30 | Expand/contract              | Model compatibility windows, old/new consumers and staged backfill with explicit tests.                                                                  | M4   |
| RF-31 | Failure injection            | Test interruption, bad SQL and partial DDL in owned fixture; record recovery path and uncertainty.                                                       | M4   |
| RF-32 | Lock observations            | Collect bounded actual timings/lock metadata from fixture; not extrapolate production downtime.                                                          | M4   |
| RF-33 | Evidence report              | Versioned JSON, Markdown and JUnit, source hashes, target class, engine version, observations, verdicts and scope.                                       | M5   |
| RF-34 | Baseline comparison          | Compare semantically equivalent checks, fixture versions and engine; label new/existing/resolved/unknown.                                                | M5   |
| RF-35 | Run history                  | Per-project bounded atomic persistence, retention, corruption recovery and import validation.                                                            | M5   |
| RF-36 | Release readiness gate       | Policy distinguishes proven failure, unknown, unsupported, blocked and skip; no green when evidence required but absent.                                 | M5   |
| RF-37 | Redaction and export         | No raw rows or credentials by default; preview redacted reports, fail closed when unsafe.                                                                | M5   |
| RF-38 | Change review                | Generate migration review summary linked to exact file/line and evidence; no automatic code edits.                                                       | M5   |
| RF-39 | CLI parity                   | validate, analyze, plan, rehearse, compare, report and gate share engine; documented exit codes.                                                         | M6   |
| RF-40 | CI integration               | Offline analysis and opt-in disposable rehearsal with explicit limits; artifacts redacted, no production secrets.                                        | M6   |
| RF-41 | Framework adapters           | Support explicit SQL outputs/manifests from Flyway, Liquibase, Prisma, TypeORM, Alembic and Go migration tools incrementally; unsupported formats clear. | M6   |
| RF-42 | Ecosystem adapters           | Optional evidence exchanges with Noditrivo, Probato PR, Orquestivo, Vinculivo, Contractivo and Vivativo.                                                 | M6   |
| RF-43 | Localization and onboarding  | Complete EN/es-AR/pt-BR, synthetic demo, actionable setup and real screenshots.                                                                          | M6   |
| RF-44 | Multi-engine parity          | Qualify PostgreSQL, MySQL, MariaDB and SQLite separately with capability matrix and real fixtures.                                                       | M6   |
| RF-45 | SQL Server expansion         | Versioned adapter, separate dialect/runtime/permission tests and acceptance.                                                                             | M9   |
| RF-46 | Document databases           | MongoDB schema/data evolution and validators as separate capability model; no fake SQL equivalence.                                                      | M9   |

## Requisitos no funcionales

| ID     | Área             | Objetivo de aceptación                                                                                                                |
| ------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| RNF-01 | Isolation        | No mutations on source databases; only disposable resources with verified ownership and identity.                                     |
| RNF-02 | Privacy          | Local-first, zero implicit network, no telemetry by default, SecretStorage and redaction.                                             |
| RNF-03 | Architecture     | Strict TypeScript; core does not import vscode, filesystem, shell or DB clients.                                                      |
| RNF-04 | Limits           | Defaults: 100 migration files, 5 MiB SQL total, 60 s per statement, 300 s per rehearsal, one run/project; explicit bounded overrides. |
| RNF-05 | Resource budgets | Default local runtime budget 2 CPU, 2 GiB memory, 2 GiB disk where enforceable; otherwise block or explain unsupported limits.        |
| RNF-06 | Reproducibility  | Record engine/version, image digest, fixture seed, config hashes, adapter version, ordering and UTC.                                  |
| RNF-07 | Compatibility    | Windows/macOS/Linux qualified individually; remote workspaces only after real tests.                                                  |
| RNF-08 | UX               | WCAG 2.2 AA target, keyboard, focus, theme support, 200% zoom, EN/ES/PT-BR.                                                           |
| RNF-09 | Performance      | Target 500 migrations or 5 MiB analysis in <=5 s on documented fixture/hardware; measure before claiming.                             |
| RNF-10 | Quality          | Core branch coverage >=80% initial floor; all critical safety tests pass; no release with unresolved required failure.                |
| RNF-11 | Storage          | Atomic writes where supported, bounded retention, schema migrations and corruption handling.                                          |
| RNF-12 | Supply chain     | Frozen lockfile, pinned CI actions, SBOM, checksum, provenance and least privilege.                                                   |

## Alcance de versiones y no objetivos

1.0 estable: PostgreSQL, MySQL, MariaDB y SQLite con soporte explícito por capacidad y versión; cualquier función no portable se declara unsupported, no se emula. SQL Server y MongoDB post-1.0; motores adicionales mediante ADR. Las migraciones se analizan offline y se ejecutan únicamente en sandbox local propio. No gestionar credenciales de producción con permisos de escritura, no capturar PII, no ejecutar down generado automáticamente, no clonar producción sin revisión independiente (fuera del alcance inicial), no garantizar SLA, RPO/RTO o cero pérdida de datos real. No simular resultados ni atribuir causalidad a un commit.

## UX no negociable

Un único clic en el icono de Persistivo en Activity Bar abre o enfoca el Control Center **en la sección central de desarrollo de VS Code**. Nunca Side Bar ni Secondary Side Bar como dashboard. No segundo clic. Instancia única por ventana; Command Palette ruta alternativa. Referencia obligatoria: Vivativo, adaptando su jerarquía, siguiente acción, plan transparente, estados y cancelación. Calidad premium y accesibilidad deben comprobarse en Extension Host real; ver [UX_UI](UX_UI.md).

## Éxito medible

Medir offline: tiempo hasta primer análisis, porcentaje de invariantes ejecutados sobre alcance declarado, detección de pérdida sintética, clasificación de drift, recuperación verificable, ausencia de secretos canary y cero mutaciones de fuente en fixtures. No tratar cobertura de schema como prueba de preservación global. No prometer fechas ni métricas obtenidas antes de medir.
