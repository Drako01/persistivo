# Seguridad, privacidad y threat model

## Trust boundaries

Workspace y SQL importado son input no confiable. Webview, filesystem, catálogo remoto, driver, Docker daemon, runner, reportes y adapters externos son límites separados. Workspace Trust obligatorio antes de lecturas sensibles o ejecución. Default offline sin telemetría ni red.

| Amenaza                | Control                                                                                                                              | Prueba                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Mutar origen por error | Tipos SourceReadOnly/OwnedDisposable separados, permisos mínimos, consultas de catálogo fijas, sin arbitrary SQL a fuente            | Spy driver y credencial sin write; target swap                                     |
| Ejecutar SQL malicioso | Parser fail-closed, allowlist capacidad, bloquear operaciones externas/privilegiadas, aislamiento y usuario SQL sin permisos de host | COPY PROGRAM, ATTACH, LOAD DATA, UDF, dblink/FDW, role change y variantes dialecto |
| Escape de container    | Sin host mounts/socket/privileged, red egress bloqueada, límites, imágenes digest verificadas; Docker host trust documentado         | Inspect exact config y negativos                                                   |
| Borrar recursos ajenos | IDs exactos + nonce + labels + journal; revalidación antes de cleanup; no prune                                                      | Nombre colisionado, target reemplazado, journal corrupto                           |
| SSRF/red               | Loopback por defecto; source externo exacto con consentimiento, DNS/IP/TLS y sin redirects/proxy implícito                           | DNS rebinding, IPv4/IPv6, metadata, TLS                                            |
| Credenciales           | SecretStorage, env CI efímero, alias en config; jamás argv/log/webview/report; no almacenar raw DSN                                  | Canary en todos los canales                                                        |
| Fuga de datos          | Metadata read-only, sin filas de negocio; fixture sintética; export preview, redacción y omisión fail-closed                         | Secrets/PII sintéticos en errores/catalog/default                                  |
| Recurso agotado        | Bounds archivos, nesting, statement/run, bytes, rows, CPU/RAM/disk, cancelación y no retry                                           | Bombas, queries lentas y disco lleno                                               |
| Traversal/symlink      | Root allowlist, realpath/file identity y atomic write                                                                                | Parent symlink, TOCTOU, escape de root                                             |
| Webview XSS            | CSP nonce, localResourceRoots, schema validation, no scripts externos, escape                                                        | HTML/JS malicioso, mensajes stale                                                  |
| Shell injection        | spawn argv fijo, no shell, no ORM scripts/import hooks                                                                               | Metacaracteres, path/args hostiles                                                 |
| Replay                 | Plan hash, expiry, target identity, scope, engine, fixture, policy; aprobación single run                                            | Mutación de config/archivo/destino                                                 |
| Supply chain           | Lockfile, imágenes/acciones fijadas, SBOM, least privilege                                                                           | Release exact-SHA y auditoría                                                      |

## Fuente read-only

Solo metadata, ledger configurado y version probes predefinidos; conexión autorizada explícitamente, no ejecutar SQL suministrado por usuario, no credenciales con permisos de escritura deliberados. Si permisos/read-only no pueden verificarse al nivel exigido, bloquear. No consultar filas de negocio, dumps, replicación ni backups reales. No TLS insecure. Cualquier necesidad futura de copiar datos anonimizados requiere ADR, revisión independiente y autorización; no incluida en v1.

## Sandbox

No confiar en SQL analysis como sandbox. SQL puede ejecutar funciones, acceder a filesystem o red según privilegios; usar aislamiento real, no mounts del usuario, rol mínimo, resource limits, red restringida y adapter capaz de verificar condiciones. Si no se puede asegurar, no ejecutar. No conectar a un container existente ni usar Docker context remoto implícito; revisar context y bloquear no soportados.

## Privacidad y retención

Guardar solo hashes, metadata mínima, observaciones agregadas y fragmentos redacted; nombres de schema pueden ser sensibles, permitir alias/omisión. No reportar raw rows, DSN, query values ni dumps. Redactar SQL literals donde no sea necesaria evidencia; si no es seguro, guardar hash y source pointer relativo. Historial 30 días/100 runs por proyecto como propuesta, límites de bytes, eliminación explícita. Nunca enviar archivos a IA ni telemetría por defecto. No afirmar compliance ni seguridad certificada.

## Central workflow boundary

Webview messages accept only exact action and nonce. No user path or SQL crosses the bridge; all file selection is host-mediated. Session tickets invalidate stale results on workspace/panel changes. Evidence preview is an untitled document with allowlisted content; no automatic disk writes. Manual save is user-controlled. Aggregate statement/finding limits are enforced across files. No live source access.

## External PostgreSQL catalog captures

The manual capture script reads fixed pg_catalog metadata in a bounded read-only transaction; it is not a proof of role permissions. Import rejects unknown fields, system scope, truncation, inconsistent metadata and limits; no credentials or identifiers in summary. The CLI/extension never runs the script, accepts SQL, opens sockets or saves captures automatically. Only use the manual script on explicitly authorized synthetic isolated fixtures while real source connector qualification remains pending.

Offline rehearsal drafts reject extra fields, unsafe isolation flags, unpinned image names, resource excess and non-synthetic fixture selection. The draft hash is not an approval. Declared target comparisons cannot produce a runtime capability or authorize cleanup. No Docker commands, external network or SQL execution in this increment.

Journal inspection accepts only known event kinds, bounded sequence and UTC timestamps, exact target digest continuity, and legal transitions. Imported journals never authorize writes to database or Docker. Explicit journal-archive creates a local redacted review with no overwrite; no automatic retention or deletion of prior reviews. Use a trusted, non-hostile local root and filesystem with hard links. No guarantee of crash-durable directory fsync or adversarial directory replacement protection across platforms.

Synthetic integrity accepts only fixed fixture spec, numeric IDs and allowlisted mutations/assertions; no imported rows, raw identifiers or SQL. Reports emit aggregate metrics and fixed assertion IDs, never generated row contents. A partial mutation sequence yields only INCONCLUSIVE assertions.

The local qualification candidate uses a trusted Linux root-owned Docker binary and socket, no inherited Docker context, pinned image, two explicit reviews, fixed fixture SQL and exact ownership rechecks. No product runtime authority is granted. See [POSTGRES_RUNTIME_QUALIFICATION](POSTGRES_RUNTIME_QUALIFICATION.md).

The explicit runtime checkpoint writer uses exclusive temporary files, file sync, no-overwrite hard links, directory sync on Linux and exact-byte verification. Hash links detect inconsistency, not authorship. No raw container IDs, nonce, SQL, rows or credentials are stored. Use trusted local filesystems; missing terminal records cannot authorize cleanup or resume. No claim of adversarial directory replacement protection or automatic retention.

The v2 backup archive remains in bounded container tmpfs, never transferred to host or accepted as input. Terminal evidence is fixed-schema and reconciled with local journal claims, not authenticated. No automatic deletion or retention.

Typed migration planning accepts only exact JSON shape and 15 fixed enum operations. No arbitrary identifiers, values or SQL. Offline plan is not a capability; real smoke executes only its hardcoded program against an explicitly fresh private CI cluster. No production/source connection.

The optional typed runtime qualification is fixed code only, included in both operator approval digests. Before each SQL command recheck the existing owned container and configuration; before each group persist intent. SQL errors expose only a validated SQLSTATE, not raw stderr. Journal review cannot authorize execution or cleanup. Synthetic metadata-only privilege smoke tests are not an external source connector attestation.

Framework manifests accept only bounded relative SQL paths and exact hashes. Each path component is checked, links rejected, files read bounded and rechecked; no automatic discovery or native tool invocation. Exchange emits fixed metrics and digests only, no names, paths, SQL, secrets or network. Local evidence unverified.

Native manifest generation requires explicit bounded relative paths or strict local Liquibase JSON sqlFile entries, reuses checked reads, and returns a local draft without writing. Native ledgers are metadata projections, not live observations. Indexed project roots cannot overlap; retention flags review only and protects incomplete/residual evidence. Candidate packaging uses an explicit trusted operator tool and never publishes.

See [PRODUCT_QUALIFICATION](PRODUCT_QUALIFICATION.md) for the per-statement private-cluster candidate, native review, redacted evidence removal, combined interactive Docker qualification and exact installed VSIX/Extension Host checks. Candidate execution remains subject to the documented gates; no publication or production authority.

See [RELEASE_DOSSIER](RELEASE_DOSSIER.md) for exact source revalidation, strict risk waivers, parent-bound statement Docker candidate, native revision projections, qualification history, fail-closed release dossier, measured offline performance/core coverage and unsigned build-to-VSIX inventory. Actual Docker and release acceptance remain independently gated.

## PostgreSQL workspace Docker candidate — 2026-12-01

Introduces interactive owned-container rehearsal for the restricted workspace DDL subset. Both provisioning and execution approvals include the exact source-bound manifest, compiled statements, fixed setup, role probe, snapshot and recovery policy. Reuses the qualified-candidate isolation/ownership/budget checks. Dedicated LOGIN role, no inherited memberships, public/temp/database CREATE denied, fixed search_path; rechecks role and source before statements. Immutable child journal bound to parent execution/target/config and offline bound review. Empty baseline and final catalog snapshot compare exact columns, types, nullability, single-column primary/unique constraints and explicit ordered indexes; evidence exports hashes only. Partial/unknown results stop; no automatic resume. Existing fixed rollback/backfill/backup/restore fixtures retained. Workspace-specific DML/backfills, down/forward recovery, independent workspace restore, live external metadata connector/SecretStorage and full UI wiring remain open. Docker/CI evidence not yet run in this session; no qualification promotion.

## Live metadata source candidate — 2026-12-01

Added an explicit PostgreSQL 16 metadata-only psql connector: exact profile, separately approved DNS and connection, pinned address and CA/client hashes, verify-full TLS, bounded program, effective role/catalog privilege checks in the same read-only transaction, ephemeral private passfile, no business rows or arbitrary SQL, redacted summary and opt-in local raw preview. VS Code command uses workspace trust, native prompts, cancellation and SecretStorage with opt-in store/replace/forget. Tests added; external TLS/permissions and host execution not run. Linux/macOS client must be root-owned and not group/world writable; Windows requires explicit hash and canonical executable path. No RF/RNF promotion. No publication.
