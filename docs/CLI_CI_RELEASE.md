# CLI, CI/CD y release

Propuesta, comandos no disponibles aún.

```sh
persistivo validate --config .persistivo/config.yaml
persistivo analyze --config .persistivo/config.yaml --out analysis.json
persistivo plan --config .persistivo/config.yaml --fixture synthetic-orders --out plan.json
persistivo rehearse --plan plan.json --allow-owned-sandbox --report report.json
persistivo compare --baseline base.json --current report.json
persistivo gate --input report.json --policy strict
persistivo report --input report.json --format junit --out result.xml
```

validate/analyze/plan offline por defecto. Rehearse exige política explícita de provisioning/ejecución, allowlist de engine/image digest, límites y validación de identidad del recurso recién creado antes de SQL. En CI no prompts: aprobación declarativa limitada al plan y target verificado, no flag genérico que permita escritura en cualquier base. Descarga de imágenes opt-in aparte. No comando apply a origen, ni cleanup global, ni credenciales en args. Exit codes: 0 gate satisfecho; 1 FAIL funcional/policy; 2 config inválida; 3 error operativo/inconclusive obligatorio; 4 bloqueo de seguridad; 130 cancelación. Strict y regression-only distinguen unknown y baseline no comparable; cleanup pendiente obligatorio bloquea.

## CI
Monorepo pnpm frozen lockfile, TypeScript strict, Prettier, ESLint, unit/integration/build. Scripts propuestos pnpm format:check, lint, typecheck, test, build, test:e2e, package, verify. Gates docs/brand: enlaces relativos, SVG seguro, PNG dimensions, JSON/CSS token parity. Pin actions SHA; permissions contents:read default, sin secretos en fork PRs, sin pull_request_target ejecutando código no confiable. Matrices con cache, timeouts y cancel-in-progress. Rehearsal jobs con runner aislado y fixtures; no credenciales reales. No reducir cobertura crítica para ahorrar costo.

## Release
1. Checklist exact-SHA, changelog SemVer, manifest publisher armotusitio/name persistivo, engines comprobado.
2. Construir VSIX único, checksum SHA-256, SBOM CycloneDX, provenance verificable. Instalar el mismo artifact y ejecutar smoke.
3. Matrix real de motores/versiones, plataformas, CLI y Extension Host; manual UX, screenshots reales con synthetic fixture.
4. Verificar nombre, registro, requerimientos actuales de Marketplace y Open VSX; README con PNG compatibles, licencia y limitaciones.
5. Publicación protegida y explícitamente autorizada por owner, credenciales mínimas/OIDC si soportado, comprobar versión descargable y documentar recuperación/rollback de release.

No publicación automática ni claims de 1.0 hasta completar gates. Mantener MIT original. No prometer RPO/RTO ni garantía de ausencia de pérdida de datos.

## Current offline subset

See [OFFLINE_CLI_EVIDENCE](OFFLINE_CLI_EVIDENCE.md) for implemented positional commands and exit codes. The proposed full interface and rehearsal commands above remain future work. No publishing enabled.

Offline evidence import and baseline comparison: `persistivo evidence ROOT FILE [SHA256]` and `persistivo baseline ROOT BEFORE AFTER`. Both return exit 3 for structurally valid but inconclusive external static evidence, 4 for blocked imports, 2 for invalid usage. No automatic disk writes.

`persistivo capture ROOT FILE [SHA256]` imports an external PostgreSQL catalog capture and emits a redacted summary (exit 3; malformed/blocked 4, invalid usage 2). No network or database execution.

`persistivo plan ROOT CONFIG DRAFT` generates a deterministic, redacted offline rehearsal draft and SHA-256. Exit 4 (BLOCKED) even for valid drafts; exit 2 for usage errors. No rehearsal or approval command. See [OFFLINE_REHEARSAL_PLAN](OFFLINE_REHEARSAL_PLAN.md).

`persistivo journal ROOT FILE [SHA256]` inspects a declared run journal. `persistivo journal-archive ROOT FILE` explicitly creates a redacted review in ROOT (no overwrite, exact-content idempotence). Both return 4 because execution/cleanup remain blocked, including successful archival; inspect JSON created flag. Invalid usage returns 2. No automatic archive from UI.

`persistivo integrity ROOT FILE [SHA256]` evaluates a local synthetic-only case and returns exit 3 (database/release INCONCLUSIVE) for valid input, 4 blocked imports, 2 invalid usage. The JSON distinguishes synthetic assertion PASS/FAIL from release verdict. No database connection or automatic writes.

`persistivo recovery ROOT FILE [SHA256]` evaluates an explicit synthetic recovery case; exit 3 for valid reports regardless of simulation result, 4 blocked imports, 2 invalid usage. No PostgreSQL connection, SQL, provisioning or cleanup. See [SYNTHETIC_RECOVERY](SYNTHETIC_RECOVERY.md).


`persistivo runtime-preflight ROOT DRAFT` explicitly probes only the local Linux Docker socket and pinned local image; exit 4 until qualification. The separate interactive qualification harness is described in [POSTGRES_RUNTIME_QUALIFICATION](POSTGRES_RUNTIME_QUALIFICATION.md). No migration apply command.

`persistivo execution-manifest ROOT CONFIG DRAFT` binds offline statement spans to SHA-256 and returns 4. `persistivo runtime-journal ROOT RUNID` validates local checkpoint chains and returns 4 even for structurally valid terminal claims. See [DURABLE_RUNTIME_EVIDENCE](DURABLE_RUNTIME_EVIDENCE.md).

`persistivo runtime-evidence ROOT RUNID [json|markdown|junit]`, `persistivo runtime-compare ROOT BEFORE AFTER`, `persistivo runtime-history ROOT all`: local unverified evidence, exit 4; see [RUNTIME_BACKUP_EVIDENCE](RUNTIME_BACKUP_EVIDENCE.md).

`persistivo independent-plan ROOT DRAFT` and `persistivo independent-review ROOT RUNID` are blocked read-only operations (exit 4). See [INDEPENDENT_RECOVERY](INDEPENDENT_RECOVERY.md).

`persistivo typed-migration ROOT FILE` emits a deterministic, nonexecutable typed fixture plan (exit 4). See [TYPED_MIGRATION_SAFETY](TYPED_MIGRATION_SAFETY.md).

`persistivo typed-review ROOT RUNID` reviews immutable local group checkpoints and parent binding (exit 4). The explicit interactive `node tools/postgres/qualify-runtime.mjs ROOT DRAFT --typed-fixture` candidate is documented in [TYPED_RUNTIME_JOURNAL](TYPED_RUNTIME_JOURNAL.md).

Framework commands: `framework-analyze ROOT MANIFEST`, `framework-ledger ROOT MANIFEST LEDGER`, `exchange-export ROOT MANIFEST CONSUMER`, `exchange-import ROOT FILE [SHA256]`, `exchange-compare ROOT BEFORE AFTER`. Exit 4, no execution authority; export to stdout only. See [FRAMEWORK_WORKBENCH](FRAMEWORK_WORKBENCH.md).


See [NATIVE_RELEASE_ENGINEERING](NATIVE_RELEASE_ENGINEERING.md) for native ingestion, indexed project review, retention preview and explicit VSIX candidate tooling. Real packaging/install and signed build provenance remain pending.


See [PRODUCT_QUALIFICATION](PRODUCT_QUALIFICATION.md) for the per-statement private-cluster candidate, native review, redacted evidence removal, combined interactive Docker qualification and exact installed VSIX/Extension Host checks. Candidate execution remains subject to the documented gates; no publication or production authority.


See [RELEASE_DOSSIER](RELEASE_DOSSIER.md) for exact source revalidation, strict risk waivers, parent-bound statement Docker candidate, native revision projections, qualification history, fail-closed release dossier, measured offline performance/core coverage and unsigned build-to-VSIX inventory. Actual Docker and release acceptance remain independently gated.

## Workspace journal recovery review

`persistivo workspace-review ROOT CONFIG RUNID` reconstructs the current workspace plan, reads its immutable checkpoints and classifies the next recovery review step. A changed source, mismatched plan or invalid journal blocks the operation. Exit 4 is conservative; even a complete journal is local-unverified and requires final target verification. No connection, mutation, resume or release authorization is performed.

For explicit independent workspace backup/restore: `pnpm build && node tools/postgres/qualify-independent.mjs ROOT DRAFT WORKSPACE_CONFIG`. Both owned container IDs and exact reviewed program are approved; no external archive imports. Evidence remains local-unverified until qualification.


## Implemented multi-engine CLI (package 2/5)

The original proposal above is historical. The positional CLI and central Control Center share engine-bound operations. No source write or general SQL execution command exists.

```text
engine-capabilities ENGINE VERSION
engine-analyze ROOT ENGINE VERSION DIRECTORY
engine-project ROOT CONFIG
engine-policy ROOT CONFIG WAIVERS
engine-framework ROOT MANIFEST [LEDGER]
engine-ledger ROOT ENGINE VERSION DIRECTORY LEDGER
sqlite-catalog ROOT FILE
sqlite-snapshot ROOT FILE
relational-catalog ROOT FILE
relational-drift ROOT BEFORE AFTER
relational-source ROOT PROFILE CLIENT
relational-plan ROOT FILE
relational-rehearse ROOT FILE [IMAGE_DIGEST]
relational-cleanup ROOT PLAN RUNID
relational-journal ROOT RUNID
relational-evidence ROOT RUNID [json|markdown|junit]
relational-compare ROOT LEFT_RUN RIGHT_RUN
relational-history ROOT all
relational-gate ROOT RUNID
```

Use the installed CLI or built CLI entry point. Interactive source, rehearsal and cleanup actions require exact SHA-256 approval, a trusted local project and current target identity; credentials are not accepted in command arguments. Rehearsal exit 0 requires actual PASS; inspection exit 3 is informational, blocked/inconclusive exit 4, usage exit 2. Local release review remains INCONCLUSIVE. Supported exact versions and native CI evidence: [MULTI_ENGINE_QUALIFICATION](MULTI_ENGINE_QUALIFICATION.md). Owner-host and VSIX qualification are not replaced by CI.

### M2 static-policy gate (candidate)

`engine-static-gate ROOT CONFIG [POLICY]` uses the same offline analysis as engine-project/engine-policy. With no policy, strict mode applies. A version-2 policy wrapper accepts engine, version, mode (strict or regression-only), baseline (null or the reviewed static baseline), and the version-1 waiver policy. A baseline is local-unverified and scope/config/rule-bound; regression-only does not exempt critical or non-waivable findings. Preserve the baseline from a trusted prior review rather than generating it from the change under review. Exit 0 is static gate PASS only; 1 is static FAIL; 3 is INCONCLUSIVE; 4 is blocked/invalid evidence. A PASS is not runtime proof, permission to execute SQL, or release approval. Release remains INCONCLUSIVE, executable false. Full integration tests NOT_RUN.
