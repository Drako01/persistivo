# Rehearsal, rollback y recuperación

## Principio

Un ensayo no es un deployment. El único destino de escritura es un recurso efímero propio, creado para ese run. Fuente y destino son tipos de dominio distintos; no existe override para aplicar en producción. La aplicación no copia datos reales ni ejecuta migraciones en bases compartidas.

## Lifecycle

1. Analizar SQL y validar dialecto, archivos, límites y capacidades.
2. Definir fixture sintética, versión de motor, digest de imagen local, política de aislamiento, presupuesto de CPU/RAM/disco/tiempo, cleanup.
3. Revisar plan de provisioning y aprobarlo; descargar imagen solo con consentimiento separado, origen conocido y digest fijado.
4. Crear container/network/volumen propios con IDs y nonce, sin mounts de host, sin socket Docker dentro, no privileged, sin host networking; loopback y red aislada sin egress verificable. Si aislamiento exigido no se puede verificar, bloquear.
5. Validar target por ID exacto, nonce, endpoint y engine/version. SQLite: archivo nuevo controlado, realpath y file identity, sin ATTACH externo. Mostrar plan final con statements, scope, expected effects, límites y recuperación; aprobación vinculada al target.
6. Cargar baseline sintética, snapshot e invariantes iniciales. Precondiciones fallidas bloquean.
7. Apply en orden exacto, journal de inicio/resultado por statement, detener al primer error no esperado. Revalidar ownership y plan antes de cada fase; no retry mutante automático.
8. Snapshot post, integridad, timings/locks acotados; registrar estados parciales.
9. Recuperación solo si plan incluyó down/compensating/restore y condiciones. Cleanup autorizado, solo recursos propios; informar residuos y comandos de recuperación revisables.

## Semánticas de recuperación

| Método                 | Qué comprueba                                                                | Qué no demuestra                                       |
| ---------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| Rollback transaccional | Estado visible tras abort/rollback cuando el motor y operaciones lo permiten | Que todo DDL es transaccional                          |
| Down migration         | SQL de reversión aportado por usuario sobre sandbox                          | Que los datos eliminados se recuperan                  |
| Compensating migration | Camino hacia adelante, nueva versión y observaciones                         | Que se pueda revertir cualquier cambio                 |
| Backup/restore         | Backup de fixture propia, restauración a segundo recurso propio, comparación | Restaurabilidad de backups reales o RPO/RTO producción |

No generar down automáticamente ni ejecutar restore sobre fuente. Comparar estructura, invariantes y datos sintéticos esperados; un comando exit 0 no es evidencia suficiente. Backup no probado = NOT RUN. DDL que causa commit implícito se trata como fase no atómica, no se oculta error parcial. Reportar tiempo medido, no extrapolar downtime de producción.

## Fallos y cleanup

Journal persistente mínimo: runId, target IDs, ownership nonce digest, createdAt, phase, statement digest, exit/cancel status, cleanup result. No guardar secretos. Cancelación interrumpe procesos propios y espera con límite; si no se conoce resultado del servidor, estado UNKNOWN y no reintentar. Al reiniciar, detectar journal stale y ofrecer inspección/cleanup explícitos solo tras validar propiedad. No ejecutar docker prune, no borrar por nombre/prefijo, no matar procesos ajenos. Cualquier recurso no verificable queda intacto con instrucciones manuales. Pruebas de crash, resource exhaustion, partial commit y cleanup failure obligatorias.

## Offline preparation subset

See [OFFLINE_REHEARSAL_PLAN](OFFLINE_REHEARSAL_PLAN.md). Drafts and synthetic fixtures are deterministic and hash-bound, always BLOCKED and non-executable. No approvals, provisioning, SQL apply or cleanup operations exposed. Imported target claims are diagnostic only. No M3 runtime gate bypass.

## Journal inspection subset

See [OFFLINE_JOURNAL_REVIEW](OFFLINE_JOURNAL_REVIEW.md). Strict replay detects malformed transitions and reports declared interruption, unknown outcome and residual resources. Cleanup claims and exact digests do not attest ownership; no resume or cleanup action. Explicit CLI archive writes only a redacted review; no runtime journal producer yet.

## Synthetic recovery candidate

See [SYNTHETIC_RECOVERY](SYNTHETIC_RECOVERY.md). Fixed synthetic scenarios now exercise rollback, authored down/forward mutations, separate in-memory restore, comparisons and compatibility projections. These do not attest real SQL, schema, backup, isolation or deployment. The plan-bound target diagnostic checks declared identity and approved resource ceilings; it cannot grant runtime authority.

## Local qualification candidate

See [POSTGRES_RUNTIME_QUALIFICATION](POSTGRES_RUNTIME_QUALIFICATION.md). Only the separate interactive harness can create an owned temporary container for a fixed synthetic SQL program. No imported migration execution; product rehearsal remains blocked.

## Durable runtime evidence candidate

The qualification harness emits an immutable checkpoint before each phase and records terminal cleanup claims. Review is read-only and cannot resume or delete a target; crash or missing tail remains uncertain. Exact statement manifests remain offline and nonexecutable. See [DURABLE_RUNTIME_EVIDENCE](DURABLE_RUNTIME_EVIDENCE.md).

## Independent recovery candidate

See [INDEPENDENT_RECOVERY](INDEPENDENT_RECOVERY.md). Explicit separate qualification only; two owned disposable targets and fixed fixture. No imported SQL or release authority.

See [PRODUCT_QUALIFICATION](PRODUCT_QUALIFICATION.md) for the per-statement private-cluster candidate, native review, redacted evidence removal, combined interactive Docker qualification and exact installed VSIX/Extension Host checks. Candidate execution remains subject to the documented gates; no publication or production authority.

See [RELEASE_DOSSIER](RELEASE_DOSSIER.md) for exact source revalidation, strict risk waivers, parent-bound statement Docker candidate, native revision projections, qualification history, fail-closed release dossier, measured offline performance/core coverage and unsigned build-to-VSIX inventory. Actual Docker and release acceptance remain independently gated.

## PostgreSQL workspace Docker candidate — 2026-12-01

Introduces interactive owned-container rehearsal for the restricted workspace DDL subset. Both provisioning and execution approvals include the exact source-bound manifest, compiled statements, fixed setup, role probe, snapshot and recovery policy. Reuses the qualified-candidate isolation/ownership/budget checks. Dedicated LOGIN role, no inherited memberships, public/temp/database CREATE denied, fixed search_path; rechecks role and source before statements. Immutable child journal bound to parent execution/target/config and offline bound review. Empty baseline and final catalog snapshot compare exact columns, types, nullability, single-column primary/unique constraints and explicit ordered indexes; evidence exports hashes only. Partial/unknown results stop; no automatic resume. Existing fixed rollback/backfill/backup/restore fixtures retained. Workspace-specific DML/backfills, down/forward recovery, independent workspace restore, live external metadata connector/SecretStorage and full UI wiring remain open. Docker/CI evidence not yet run in this session; no qualification promotion.
