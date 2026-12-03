# Arquitectura técnica

Propuesta inicial. Modular monorepo pnpm, TypeScript strict, sin backend SaaS. KISS, DRY, SOLID, YAGNI. Evaluar dependencias reales y licencia antes de adoptar. Fijar toolchain y VS Code engines en M1.

```mermaid
flowchart TD
  UI[Central WebviewPanel] --> Host[Extension host]
  CLI[CLI] --> App[Application services]
  Host --> App
  App --> Core[Domain: migrations / schema / integrity / policy]
  App --> Ports[Ports: parser / catalog / runner / isolation / store]
  Ports --> PG[PostgreSQL adapter]
  Ports --> MY[MySQL and MariaDB adapters]
  Ports --> SQ[SQLite adapter]
  Ports --> Sandbox[Owned disposable runtime]
  Ports --> Storage[Local evidence and SecretStorage]
  App --> Report[Evidence / comparison / gates]
```

| Módulo propuesto     | Responsabilidad                                       | Restricción                          |
| -------------------- | ----------------------------------------------------- | ------------------------------------ |
| packages/core        | Modelos, reglas, diff, invariantes, veredictos        | Sin IO/vscode/DB                     |
| packages/application | Use cases analyze, plan, rehearse, recover, compare   | No credenciales persistidas directas |
| packages/adapters    | Parsers, catálogo, drivers, Docker/SQLite, filesystem | No omitir policy                     |
| packages/extension   | Activación lazy, commands, SecretStorage y bridge     | Nunca tokens a webview               |
| packages/ui          | View models, i18n, accessibility y state              | Sin red/SQL directo                  |
| packages/cli         | Comandos y exit codes                                 | Mismo motor                          |
| fixtures             | APIs de catálogo y BD sintéticas versionadas          | Sin PII                              |

## Entidades

ProjectRef, MigrationSource (path relativo/hash/orden), EngineProfile (family/version/capabilities), SchemaSnapshot (scope, objects, provenance), StaticFinding (rule/source/severity/limitations), TargetIdentity (owned resource ID, nonce, image digest, endpoint), FixtureDefinition (seed, schema, assertions), ExecutionPlan (canonical digest, limits, permissions, expiresAt), RunJournal, EvidenceReport, BaselineRef, RecoveryPlan.

## Flujo

1. Carga bounded de archivos locales, hashes y dialecto. Analizar offline, sin ejecutar.
2. Opcional: consentimiento independiente para catálogo/ledger read-only. Consultas predefinidas, permisos mínimos y target validado; no cargar filas de negocio.
3. Plan de ensayo: fuente exacta, versiones, fixture, presupuesto, acciones, target reservado y cleanup. Aprobar intención de provisionar; una vez creado, verificar identidad concreta y mostrar plan final vinculado a ella antes de ejecutar SQL.
4. Ejecutar en sandbox propio, verificar ownership/identidad por fase, registrar journal y snapshots. No reintentar mutaciones sin revisión; detener ante error; tratar DDL no transaccional explícitamente.
5. Ejecutar invariantes y recuperación solo si preaprobada; registrar residuos y cleanup.
6. Persistir evidencia mínima redactada; comparar solo equivalentes, exportación explícita.

Estados: idle → analyzed → planned → provision-approved → provisioned → target-verified → execution-approved → running → completed/failed/cancelled → cleanup-pending/cleaned. Plan caduca ante cambio de hashes, destino, política, fixture o proyecto. Exclusión mutua y AbortSignal. Cierre del host no implica éxito ni limpieza; journal permite recuperación.

## ADR iniciales

ADR-001 local-first; ADR-002 motor compartido y puertos; ADR-003 offline-first y ejecución solo descartable; ADR-004 capability matrix por motor; ADR-005 plan hash y doble etapa de autorización; ADR-006 no ejecución de scripts importados; ADR-007 evidencia conservadora; ADR-008 UI central (WebviewPanel, un clic Activity Bar, Vivativo); ADR-009 PostgreSQL primero, expansiones por pruebas. Adoptar después de spike; cualquier cambio registra contexto, opciones, decisión, consecuencias y migración.

## Persistencia

Config versionable .persistivo/ opt-in sin secretos, historial por workspace o directorio CLI explícito, schemaVersion, atomic write y bounded retention. No usar path absoluto como identidad exportada; proteger symlink, traversal y TOCTOU. Integración con otros productos opt-in, no IPC obligatorio.
