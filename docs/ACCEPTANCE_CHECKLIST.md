# Checklist de aceptación

## M5 — calificación local integral 0.5.0

M4 mergeado (#38) y v0.4.0 publicado. Candidato M5 con calificación local integral PASS en Windows y WSL sobre `8c191ba478ace5c97c0d8196cfb321a83068c40b`. M5.G local PASS para el alcance soportado. Quality exact-head y publicación pendientes. Ver [M5_EVIDENCE_QUALITY.md](M5_EVIDENCE_QUALITY.md) y [CONTINUITY_STATE.md](CONTINUITY_STATE.md).

## M4 — candidato 0.4.0 calificado localmente

Rama `feat/m4-integrity-rollback-040`; RF-24–32 con calificación local acumulativa del subset soportado. Ver [M4_INTEGRITY_RECOVERY.md](M4_INTEGRITY_RECOVERY.md) y [CONTINUITY_STATE.md](CONTINUITY_STATE.md). CI y publicación pendientes; no M5.

## M3 — checkpoint de desarrollo

M3 en desarrollo en `feat/m3-isolated-rehearsal-030`, checkpoint de código `37da7d1d1497ff6bbbc44d20ecb172a822298268`: mejoras de approvals, provisioning, journal v2, fixtures sintéticas, CLI, clasificación de fallos, snapshots y drift con evidencia enlazada. Alcance y pendientes en [M3_ISOLATED_REHEARSAL.md](M3_ISOLATED_REHEARSAL.md). Tests NOT_RUN para este SHA; no se cierran RF ni gates, no hay candidato 0.3.0 completo ni PR.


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

## Release preparation — 2026-12-02

- PR #31 exact head `ece11b4211046a942ba843dd539ae36feeb88e78`: both Quality runs
  [46966937539](https://github.com/Drako01/persistivo/actions/runs/46966937539) and
  [46966918772](https://github.com/Drako01/persistivo/actions/runs/46966918772) passed the three
  offline-core jobs but failed Installed VSIX E2E before host startup: Chromium's downloaded
  SUID helper was not root-owned with mode 4755. The Linux hosted runner now pre-downloads both
  pinned editors and configures/verifies only their chrome-sandbox helpers before qualification.
  No sandbox disable flag, test suppression or release authorization. Corrected exact-head CI pending.

- Base PR #30 merged; all three required jobs passed on `c189623a5910261b105348e5f897f97761c30d67`.
- Owner minimum VS Code 1.147.0 implemented. Installed real-code E2E PASS on 1.147.0 and 1.149.0:
  analysis, owned SQLite rehearsal, down/forward, backup, denial, failure, cancellation and cleanup.
- Normal installed UI PASS: pointer launcher, native digest approvals, actual rehearsal, Markdown export;
  light/dark/high-contrast and approximately 207% zoom inspected. Real screenshots included in package inventory.
- Native prompt focus and cancelled-export review retention fixed; observed checks no longer labelled static.
- Publish workflow and provenance/receipt guards implemented and tested; no publication triggered.
- README/localized guides, release setup and validation report pass Markdown quality check.
- Final branch CI and exact VSIX receipt pending; owner acceptance and registry OIDC registration remain explicit.

## Current continuation — 2026-12-02

- PR #30 initial head `8c4410657148c893f8d241682d378d8d88e0364e`, Quality `46956341297`:
  Windows format check FAIL on 306 CRLF-checked-out files. Explicit repository text LF policy added;
  the corrected exact head must pass all required checks. No failure or acceptance status suppressed.
- AutoMerge request rejected by automatic approval review because complete acceptance gates remain
  pending. AutoMerge NOT enabled; production qualification and integration approval remain distinct.
- Base verified live: merged PR #29, main `6e0f467a25b2b136d0f1a52064f3efaf5fb425df`; active branch
  `feat/complete-product-experience-30`, existing HEAD `29772a3f90ca7fcb6d9e229b0681626e3a27d1c2`
  plus accumulated local corrections. No pre-existing work discarded.
- `pnpm.cmd typecheck`, `pnpm.cmd format:check`: PASS on Windows x64 / Node 24.22.3.
- `pnpm.cmd test:coverage:gate`: PASS, 834 tests / 832 passed / 0 failed / 2 platform skips;
  core lines 96.98%, branches 90.22%, functions 97.40%. This precedes the scoped brand CSS addition.
- After brand integration, 27 focused UI tests PASS; canonical action/text color pairs meet 4.5:1,
  all three locales preserve nonce-protected CSS, and high-contrast/focus hooks remain present.
  These automated checks do not certify rendered contrast in every editor theme.
- Real host command `node tools/vscode/run-host-smoke.mjs CODE_EXE`: PASS, central editor, singleton,
  close/reopen, public Activity Bar container command, actual SQLite analysis and three locale changes.
  The inherited `ELECTRON_RUN_AS_NODE` defect was reproduced and fixed; process-boundary regression PASS.
- `pnpm.cmd test:benchmark`: PASS, synthetic 100-file / 5 MiB / 2000-statement fixture;
  median 394.22 ms, maximum 394.58 ms, target 5000 ms, Windows x64 / 16 logical CPUs / 32687 MiB RAM.
- Ruleset verified: squash PR, resolved review threads, strict required Ubuntu/Windows/macOS checks.
  Current-tree CI and corrected VSIX qualification must be recorded separately after execution.
- Normal-mode installed panel was observed via Computer Use. The subsequent keyboard action was blocked
  by the automatic approval review usage limit and did not execute. Physical click, keyboard/screen reader,
  zoom/theme comparison and corrected-style visual acceptance remain pending; no RF/RNF promoted.
- Corrected-code VSIX packaging and isolated installed smoke PASS; 256 exact files and manifest match.
  Artifact and hash in [continuity](CONTINUITY_STATE.md); subsequent documentation is recorded separately.
  Frozen offline install and nineteen focused tooling/brand tests PASS. Markdown fallback was executed;
  pre-existing historical formatting warnings remain, with no new continuation-section warnings.

## Local verification — 2026-12-02 IDE session

### Resumed host and package verification

- Remote base `29772a3f90ca7fcb6d9e229b0681626e3a27d1c2`:
  [Quality 46900574312](https://github.com/Drako01/persistivo/actions/runs/46900574312) SUCCESS on all
  three platforms; authenticated inspection works through the visible IDE terminal.
- Working-tree Windows URI correction: failing regression reproduced, fixed, ten related tests PASS.
- Real Extension Host smoke PASS: central editor, singleton, close/reopen, Activity Bar container
  command, actual isolated SQLite offline analysis and EN/es-AR/pt-BR changes.
- `pnpm package:candidate node_modules/@vscode/vsce/vsce 4.1.1` PASS; exact inventory 254 files,
  checksum, inspection and packaged-file SBOM generated.
- Exact VSIX `c55e9d7e903dbc3481a32057f726df36a8ac6055c1a2c5ba7e0e37b1bc15dcdb` installed smoke PASS,
  with 254 files and manifest verified before and after Extension Development Host execution.
- Consolidated local coverage gate: 826 tests, 824 PASS, 0 FAIL, 2 platform-specific SKIP;
  core branches 90.25%. Three additional CLI path/guard regression tests PASS.
- No full RF/RNF closure: physical click, visual/accessibility acceptance, normal installed usage,
  owner-host Docker and release evidence remain separate. The tested VSIX predates these documentation
  edits. Commands, artifact location and limitations: [continuity](CONTINUITY_STATE.md).

### Prior local verification

Branch `feat/complete-product-experience-30`, base HEAD
`29772a3f90ca7fcb6d9e229b0681626e3a27d1c2` plus uncommitted format and smoke-cleanup corrections.
Windows x64 / Node `v24.22.1` / pnpm `10.11.0`:

- PASS: frozen dependency install, `pnpm typecheck`, build through `pnpm test:coverage:gate`,
  and `pnpm format:check` after correcting the formatting failure.
- PASS: coverage gate, 823 tests / 821 passed / 0 failed / 2 platform-specific skipped;
  core lines 96.98%, branches 90.19%, functions 97.40%.
- PASS: `node --test tests/smoke-cleanup.test.mjs`, 2 additional regression tests.
- BLOCKED: live PR/CI inspection (GitHub HTTP 401) and real Extension Host startup
  (VS Code installation ACL failure before extension activation). Installed VSIX and visual
  acceptance remain pending. No RF/RNF acceptance is promoted from these local results.

Exact failure, command and next action: [continuity](CONTINUITY_STATE.md).

## Historical acceptance and requirements

Estado inicial: NOT RUN / pendiente. Para completar un ID registrar fecha UTC, SHA, comando, entorno, resultado, enlace y limitación. Documentación, mockups y pruebas sintéticas aisladas no sustituyen E2E real.

| ID                                 | Estado                                | Gate mínimo                                                                                                                                              | Hito |
| ---------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| RF-01 Workspace isolation          | Parcial / NOT RUN                     | Select a root/subproject, invalidate plans on switch, isolate history.                                                                                   | M1   |
| RF-02 Migration discovery          | Parcial / NOT RUN                     | Recognize explicit SQL directories and configured migration tools; list ordered files, exact hashes, gaps and duplicates.                                | M1   |
| RF-03 Engine capabilities          | Parcial / NOT RUN                     | Identify dialect/version from declared configuration or approved probe; unsupported features stay unknown.                                               | M1   |
| RF-04 SQL inspection               | Parcial / NOT RUN                     | Parse statements with dialect-aware locations; flag unsupported constructs, never split on semicolons naively.                                           | M1   |
| RF-05 Schema snapshot              | Parcial / NOT RUN                     | Normalize catalog objects with provenance, namespace, columns, constraints, indexes and supported metadata.                                              | M1   |
| RF-06 Control Center               | Parcial / NOT RUN                     | One Activity Bar click opens/reveals central WebviewPanel, never sidebar; Vivativo benchmark.                                                            | M1   |
| RF-07 Destructive DDL              | Parcial / NOT RUN                     | Identify DROP, TRUNCATE, column removal and destructive transformations; distinguish static inference from observed effect.                              | M2   |
| RF-08 Type and nullability changes | Parcial / NOT RUN                     | Identify narrowing, conversion, NOT NULL, defaults and validation requirements.                                                                          | M2   |
| RF-09 Constraint changes           | Parcial / NOT RUN                     | Identify PK/FK/unique/check changes, referential actions and validation gaps.                                                                            | M2   |
| RF-10 Index and lock risks         | Parcial / NOT RUN                     | Explain likely blocking/rewrite risk per engine/version; unknown when insufficient evidence.                                                             | M2   |
| RF-11 Data migrations              | Parcial / NOT RUN                     | Detect broad UPDATE/DELETE, backfills, unsafe assumptions and irreversible steps, without executing.                                                     | M2   |
| RF-12 Schema drift                 | Parcial / NOT RUN                     | Compare expected and observed snapshots by object identity, dialect and scope; no silent normalization of semantic differences.                          | M2   |
| RF-13 Migration ledger             | Parcial / NOT RUN                     | Read approved ledger metadata; detect missing, duplicate, reordered, checksum-changed or unapplied migrations; never edit ledger.                        | M2   |
| RF-14 Dependencies and ordering    | Parcial / NOT RUN                     | Build evidence-backed object dependency and migration graph; detect cycles and unresolved links.                                                         | M2   |
| RF-15 Risk policy                  | Parcial / NOT RUN                     | Versioned rules, severity, rationale, source span and explicit waivers with reason/expiry; no numeric certainty score.                                   | M2   |
| RF-16 Environment classification   | Parcial / NOT RUN                     | Default offline; read-only source optional; execution restricted to tool-owned disposable target.                                                        | M3   |
| RF-17 Disposable provisioning      | Parcial / NOT RUN                     | Provision uniquely labeled local container or owned SQLite copy, isolated network, limits and cleanup manifest.                                          | M3   |
| RF-18 Plan and approval            | Parcial / NOT RUN                     | Show exact statements, ordered files, tool versions, target identity, limits and cleanup; bind approval to immutable plan digest.                        | M3   |
| RF-19 Synthetic fixtures           | Parcial / NOT RUN                     | Seed deterministic test data with edge cases and expected invariants; never copy live rows implicitly.                                                   | M3   |
| RF-20 Migration runner             | Parcial / NOT RUN                     | Execute reviewed SQL in engine-specific sequence; journal per statement, stop on failure; handle nontransactional DDL.                                   | M3   |
| RF-21 Pre/post snapshots           | Parcial / NOT RUN                     | Capture supported catalog and invariant observations before and after apply.                                                                             | M3   |
| RF-22 Cancellation and cleanup     | Parcial / NOT RUN                     | Abort own operations, preserve partial outcome, only remove owned resources; show residual resources.                                                    | M3   |
| RF-23 Rehearsal recovery           | Parcial / NOT RUN                     | Persist minimal run journal, identify interrupted or stale runs, offer explicit safe cleanup.                                                            | M3   |
| RF-24 Invariant DSL                | Subset / local PASS; CI pendiente    | Typed declarative checks of counts, nulls, uniqueness, FK integrity, ranges and aggregate reconciliation.                                                | M4   |
| RF-25 Data preservation            | Subset / local PASS; CI pendiente    | Compare synthetic fixture IDs, row counts and selected checksums/values according to explicit invariants.                                                | M4   |
| RF-26 Backfill verification        | Subset / local PASS; CI pendiente    | Measure completion, remaining nulls, duplicate and out-of-range counts on fixture.                                                                       | M4   |
| RF-27 Rollback rehearsal           | Subset / local PASS; CI pendiente    | Execute authored down migration only in disposable target; compare schema/data and state before/after.                                                   | M4   |
| RF-28 Backup restore rehearsal     | Subset / local PASS; CI pendiente    | Create and restore backup of disposable fixture into second owned target; verify integrity and report limitations.                                       | M4   |
| RF-29 Forward recovery             | Subset / local PASS; CI pendiente    | Rehearse explicitly authored compensating migration on disposable target; never invent a rollback.                                                       | M4   |
| RF-30 Expand/contract              | Subset / local PASS; CI pendiente    | Model compatibility windows, old/new consumers and staged backfill with explicit tests.                                                                  | M4   |
| RF-31 Failure injection            | Subset / local PASS; CI pendiente    | Test interruption, bad SQL and partial DDL in owned fixture; record recovery path and uncertainty.                                                       | M4   |
| RF-32 Lock observations            | Subset / local PASS; CI pendiente    | Collect bounded actual timings/lock metadata from fixture; not extrapolate production downtime.                                                          | M4   |
| RF-33 Evidence report              | Implementado / PASS local del alcance probado; CI pendiente                     | Versioned JSON, Markdown and JUnit, source hashes, target class, engine version, observations, verdicts and scope.                                       | M5   |
| RF-34 Baseline comparison          | Implementado / PASS local del alcance probado; CI pendiente                     | Compare semantically equivalent checks, fixture versions and engine; label new/existing/resolved/unknown.                                                | M5   |
| RF-35 Run history                  | Implementado / PASS local del alcance probado; CI pendiente                     | Per-project bounded atomic persistence, retention, corruption recovery and import validation.                                                            | M5   |
| RF-36 Release readiness gate       | Implementado / PASS local del alcance probado; CI pendiente                     | Policy distinguishes proven failure, unknown, unsupported, blocked and skip; no green when evidence required but absent.                                 | M5   |
| RF-37 Redaction and export         | Implementado / PASS local del alcance probado; CI pendiente                     | No raw rows or credentials by default; preview redacted reports, fail closed when unsafe.                                                                | M5   |
| RF-38 Change review                | Implementado / PASS local del alcance probado; CI pendiente                     | Generate migration review summary linked to exact file/line and evidence; no automatic code edits.                                                       | M5   |
| RF-39 CLI parity                   | Parcial / NOT RUN                     | validate, analyze, plan, rehearse, compare, report and gate share engine; documented exit codes.                                                         | M6   |
| RF-40 CI integration               | Parcial / NOT RUN                     | Offline analysis and opt-in disposable rehearsal with explicit limits; artifacts redacted, no production secrets.                                        | M6   |
| RF-41 Framework adapters           | Parcial / NOT RUN                     | Support explicit SQL outputs/manifests from Flyway, Liquibase, Prisma, TypeORM, Alembic and Go migration tools incrementally; unsupported formats clear. | M6   |
| RF-42 Ecosystem adapters           | Parcial / NOT RUN                     | Optional evidence exchanges with Noditrivo, Probato PR, Orquestivo, Vinculivo, Contractivo and Vivativo.                                                 | M6   |
| RF-43 Localization and onboarding  | Parcial / NOT RUN                     | Complete EN/es-AR/pt-BR, synthetic demo, actionable setup and real screenshots.                                                                          | M6   |
| RF-44 Multi-engine parity          | Parcial / final qualification pending | Qualify PostgreSQL, MySQL, MariaDB and SQLite separately with capability matrix and real fixtures.                                                       | M6   |
| RF-45 SQL Server expansion         | Pendiente                             | Versioned adapter, separate dialect/runtime/permission tests and acceptance.                                                                             | M9   |
| RF-46 Document databases           | Pendiente                             | MongoDB schema/data evolution and validators as separate capability model; no fake SQL equivalence.                                                      | M9   |

## RNF

- [ ] RNF-01 — Isolation: No mutations on source databases; only disposable resources with verified ownership and identity.
- [ ] RNF-02 — Privacy: Local-first, zero implicit network, no telemetry by default, SecretStorage and redaction.
- [ ] RNF-03 — Architecture: Strict TypeScript; core does not import vscode, filesystem, shell or DB clients.
- [ ] RNF-04 — Limits: Defaults: 100 migration files, 5 MiB SQL total, 60 s per statement, 300 s per rehearsal, one run/project; explicit bounded overrides.
- [ ] RNF-05 — Resource budgets: Default local runtime budget 2 CPU, 2 GiB memory, 2 GiB disk where enforceable; otherwise block or explain unsupported limits.
- [ ] RNF-06 — Reproducibility: Record engine/version, image digest, fixture seed, config hashes, adapter version, ordering and UTC.
- [ ] RNF-07 — Compatibility: Windows/macOS/Linux qualified individually; remote workspaces only after real tests.
- [ ] RNF-08 — UX: WCAG 2.2 AA target, keyboard, focus, theme support, 200% zoom, EN/ES/PT-BR.
- [ ] RNF-09 — Performance: Target 500 migrations or 5 MiB analysis in <=5 s on documented fixture/hardware; measure before claiming.
- [ ] RNF-10 — Quality: Core branch coverage >=80% initial floor; all critical safety tests pass; no release with unresolved required failure.
- [ ] RNF-11 — Storage: Atomic writes where supported, bounded retention, schema migrations and corruption handling.
- [ ] RNF-12 — Supply chain: Frozen lockfile, pinned CI actions, SBOM, checksum, provenance and least privilege.

## Gates críticos adicionales

- [ ] Fuente real/simulada rechaza todos los paths mutantes; target propio verificado antes de cada ejecución.
- [ ] Nunca usar volumen, container, network o database ajeno ni eliminarlo por nombre/prefijo.
- [ ] Clic único abre WebviewPanel central, sin dashboard lateral; cierre/reapertura, teclado, temas e i18n reales.
- [ ] Comparar capturas reales con Vivativo: diseño premium, siguiente acción contextual, errores accionables y sin overflow.
- [ ] Verificar diferencia entre rollback transaccional, down migration y restore; DDL parcial no se oculta.
- [ ] Credenciales canary ausentes en UI, logs, JSON, Markdown, JUnit y artifacts.
- [ ] Aprobación identidad, exportaciones, nombre comercial, documentación real, SBOM, checksum y publicación autorizada.

## M1 increment — 2026-12-01

Local CLI and core tests added; no verified test results yet. Commands: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`. CI matrix configured; exact tested SHA and run links pending. See [limitations](M1_OFFLINE_ANALYSIS.md). No E2E or release authorization implied.

### CI evidence — initial M1 candidate

- 2026-12-01 UTC, PR head `17d573ca75e25abdf476ad8f61b51cc0e9a6dda6`, tested merge SHA `25bd2a3c06706dfefea0b1b83194af51cdac0c2f`, Node 22.16.0 / pnpm 10.11.0, [Quality run 46720753940](https://github.com/Drako01/persistivo/actions/runs/46720753940).
- `pnpm install --frozen-lockfile`, `pnpm typecheck`: PASS on Linux, macOS and Windows. `pnpm test`: PASS Linux/macOS; Windows 8 PASS / 1 FAIL (`SOURCE_CHANGED` at path/handle identity comparison).
- Correction uses handle-to-handle identity verification with bounded reads and unchanged symlink rejection. New candidate remains NOT RUN until CI completes. No RF closed; adversarial race protection and E2E pending.

### Verified M1 offline candidate

- 2026-12-01 UTC — PR #4 head `d4cc7de541cda252894ed21ff4f350c4ee5d7203`, merged main `f8ad002bbea69ded60a5e5b9388432c489381c48`. [Quality run 46721690722](https://github.com/Drako01/persistivo/actions/runs/46721690722): frozen install, typecheck and tests PASS on Linux, Windows and macOS; Node 22.16.0 / pnpm 10.11.0. Scope: bounded offline discovery, no DB or extension-host E2E.

### M1 Control Center increment

- RF-01/06 and RF-43 partial: root selection, trusted local offline analysis, single central panel, Activity Bar visibility launcher, command alternative, three localized catalogs, stale request rejection and escaped metadata. No execution or catalog access.
- New unit/contract tests and existing CI matrix; candidate NOT RUN at authoring. Real Extension Host single-click, accessibility and visual comparison remain NOT RUN; no RF closed.

### Verified M1 Control Center candidate

- 2026-12-01 UTC: PR #5 head `10c4781ba2c89a90028d7fff7a52a0c13446f634`, tested PR merge `d2477391c7cbe13ddec478a26bff964839c93798`, squash main `d607c841d6ecad2dc889e1806539d70fbb7dafeb`. [Quality run 46722364932](https://github.com/Drako01/persistivo/actions/runs/46722364932): frozen install, typecheck and tests PASS on Linux/Windows/macOS (Node 22.16.0, pnpm 10.11.0). Real Extension Host and UX gates remain NOT RUN.

### M1 PostgreSQL schema intelligence increment

- RF-04: bounded grammar for a deliberately restricted set of CREATE TABLE, DROP TABLE and TRUNCATE statements, with source spans and no execution. Unknown/malformed constructs never acquire executable status. Discovery exposes only statement categories and locations, not identifiers or literals from SQL.
- RF-05: strict catalog snapshot normalization for explicit metadata input, including namespace scope, columns, constraints and indexes; no live source access and no assertion of completeness. Fixture contract and negative tests. See [M1_SCHEMA_INTELLIGENCE](M1_SCHEMA_INTELLIGENCE.md).
- New candidate NOT RUN at authoring. Full dialect parser, real catalog probe, source privacy and extension-host gates remain pending; no RF closed.

### Verified PR #6 and M2 static intelligence candidate

- PR #6 head `908634073fb57b5953bbe19d87f755ecc3946c88`, merged main `109a05fd17c87c957ba2156e921eb3eb337f26d0`, [Quality 46723232965](https://github.com/Drako01/persistivo/actions/runs/46723232965): frozen install, typecheck and tests PASS on Linux, Windows, macOS (Node 22.16.0/pnpm 10.11.0). Real catalog and extension-host gates still pending.
- RF-04, RF-07–15 partial: expanded restricted grammar, versioned static findings, conservative declared schema comparison, ledger discrepancy detection, FK graph, exact-scope waiver policy and localized risk summary. See [M2_STATIC_INTELLIGENCE](M2_STATIC_INTELLIGENCE.md). No M1 exit gate claimed; these are offline foundations shared with M2. Candidate NOT RUN. No execution or live database access.

### Verified PR #7 and offline workflow candidate

- PR #7 head `ed315822afccc247d38fa3557bc9affab3a95ce8`, merged main `853d5516ba5e4188c09a3db35ab65e867359f2cf`, [Quality 46725828478](https://github.com/Drako01/persistivo/actions/runs/46725828478): completed SUCCESS for existing three-platform matrix (Node 22.16.0/pnpm 10.11.0; frozen install, typecheck, tests). No live catalog or runtime validation.
- RF-01/02/05/12/13/14/33/36/37/38/39/43 partial: strict local JSON config and ledger import, bounded file reader reuse, catalog digest/summary, compare/ledger CLI, allowlist redacted evidence, Markdown/JUnit, fail-closed gate, localized detailed findings. Shared offline foundations only; no M1 gate closed, no live connection, rehearsal, persistence or publishing. See [OFFLINE_CLI_EVIDENCE](OFFLINE_CLI_EVIDENCE.md). Candidate NOT RUN; E2E pending.

### Verified PR #8 and central workflow candidate

- PR #8 head `e753e97c5cb3cc45b3a423755db2ce9b5287a7d5`, merged main `66e45401de69fd1337e4492a143de274e13a0ef4`, [Quality 46728027663](https://github.com/Drako01/persistivo/actions/runs/46728027663): frozen install, typecheck, tests PASS on Linux, Windows, macOS (Node 22.16.0/pnpm 10.11.0).
- RF-01/05/06/12/13/33/37/38/43 partial: central configured project analysis, declared catalog/comparison/ledger, redacted evidence preview, localized controls, strict action bridge and session ticket invalidation, config digest revalidation, aggregate statement/finding limits and host-contract tests. See [CENTRAL_OFFLINE_WORKFLOWS](CENTRAL_OFFLINE_WORKFLOWS.md). No live DB, automatic file writes, E2E or M1 closure; candidate NOT RUN.

### PR #9 CI incident — VS Code Thenable contract

- 2026-12-01 UTC, PR head `c163cbb3c3b1311d0106d428ef22ccdb4ef5bf17`, tested merge `42d26c4cb840ad2b5ba376e8a701b0726497250e`, [Quality 46729385973](https://github.com/Drako01/persistivo/actions/runs/46729385973): frozen install PASS on all three platforms; typecheck FAIL on all three; tests skipped. Linux/Windows logs confirm TS2739 at host.ts:56:64: VS Code showInputBox returns Thenable rather than native Promise.
- Correction: accept PromiseLike at prompt boundary, preserve strict typing and awaited cancellation checks, add thenable regression and use thenable in mock host. New candidate NOT RUN until matrix completes; no gate bypass or RF closure.

### Verified PR #9 and PostgreSQL offline intelligence candidate

- PR #9 corrected head `9ad7cd1090206522dc074f55693e666d2ba58afd`, squash main `99d4b0e8d6af1f0afc385ba1a667ab172846fad6`, [main Quality 46729992520](https://github.com/Drako01/persistivo/actions/runs/46729992520): frozen install, typecheck and tests PASS on Ubuntu, Windows and macOS; cumulative main validated. No real host/DB E2E implied.
- RF-04/05/07–12/15/37 partial: additional bounded PostgreSQL grammar (literal defaults, scalar updates, null filters, renames, FK actions, ordered indexes, temporal/array types), versioned static findings, optional declared catalog metadata and conservative difference certainty, strict JSON structure and duplicate-key rejection across imports, final statement budget correction and regression tests. Candidate CI NOT RUN at authoring; no RF closed. No source connection, execution, publication or new dependencies.

- PR #10 initial head `f253b7446d3375c3350575f8794612130eda6982`, [Quality 46730711914](https://github.com/Drako01/persistivo/actions/runs/46730711914): Ubuntu/macOS typecheck FAIL (TS2322, enum literal widening); tests skipped on failed jobs. Fix literal tuple inference for identity, FK match and index method. Corrected candidate NOT RUN at authoring. No bypass.

### Verified PR #10 and offline evidence baseline candidate

- PR #10 head `c3ce48688309af6daea500498ef9e09a1a3a9944`, merged main `f03e80b454bfea0599a04fab35cbd08701b11cae`, [PR Quality 46730882619](https://github.com/Drako01/persistivo/actions/runs/46730882619) and [main Quality 46731028620](https://github.com/Drako01/persistivo/actions/runs/46731028620): frozen install, typecheck and tests PASS Ubuntu/Windows/macOS.
- RF-33/34/36/37/38/39/43 partial: strict offline evidence import with exact field projection, count/order reconciliation, optional input digest pin, explicit external-unverified provenance, conservative source/finding baseline comparison, redacted CLI and central three-locale workflows. Shared offline foundation, not runtime regression qualification. Candidate NOT RUN; no RF closed, no live DB or execution.

### Verified PR #11 and PostgreSQL catalog capture candidate

- PR #11 head `7d26cf0d3f5bfd4268cc71555e73951161ca7942`, merged main `634e577c19bc2749b15e128c4403144ef24083ed`, [PR Quality 46731982237](https://github.com/Drako01/persistivo/actions/runs/46731982237) and [main Quality 46733059151](https://github.com/Drako01/persistivo/actions/runs/46733059151): frozen install, typecheck and tests PASS on Ubuntu/Windows/macOS.
- RF-03/05/12/14/16/37/39/43 partial: reviewed manual PostgreSQL metadata extraction script (fixed pg_catalog queries, read-only transaction, limits, omissions), strict external capture import, redacted SHA-256 summary, CLI and central workflow in three locales, explicit strongly connected dependency components and unresolved-dependent propagation. SQL script has NOT RUN against a real server; no source connector or permissions attestation, no engine qualification, no runtime/host E2E, no RF closed. Candidate CI NOT RUN.

### Verified PR #12 and offline rehearsal planning candidate

- PR #12 head `340e952433e9d8e735d3156ff8183b21d3508418`, merged main `17b0accac35334e1534ed018c6d4e5e7bb6dad00`, [PR Quality 46733973552](https://github.com/Drako01/persistivo/actions/runs/46733973552) and [main Quality 46734145010](https://github.com/Drako01/persistivo/actions/runs/46734145010): frozen install, typecheck and tests PASS on Ubuntu/Windows/macOS.
- RF-16/18/19/24/39/43 partial foundation: offline draft schema, fixed resource/isolation bounds, deterministic synthetic rows and expected aggregates, exact input/fixture/plan SHA-256, static blockers, offline declared target identity check, redacted CLI and central three-locale plan summary. No M3 execution gate advanced: source/runtime/real host qualification still pending; imported claims cannot authorize operations. Candidate NOT RUN; no RF closed.

### Verified PR #13 and journal recovery candidate

- PR #13 head `026f304afb8adaf56c2fcdc76700eaaf18bdddf0`, merged main `bfbe48f0d4ad89f16ff693e029a5f0672ccfeaca`, [PR Quality 46736128898](https://github.com/Drako01/persistivo/actions/runs/46736128898) PASS; [main Quality 46736317287](https://github.com/Drako01/persistivo/actions/runs/46736317287) all three platform jobs PASS.
- RF-20/22/23/35/37/39/43 partial: strict imported run journal event/state validation, interrupted/provisioning/statement/cancel/cleanup diagnostics, redacted review, explicit immutable archive, CLI and central three-locale inspection, transition and archive tests. No real runner, cancellation, cleanup, persistent runtime journal, retention or ownership attestation; external claims remain BLOCKED. Candidate NOT RUN; no RF closed.

### Verified PR #14 and synthetic integrity candidate

- PR #14 head `19cb36f826145d3a5a25b0a7a94bb309d6612fee`, merged main `e536004706c07f2958d643bb41a650ea3500e079`, [PR Quality 46737000333](https://github.com/Drako01/persistivo/actions/runs/46737000333) and [main Quality 46737167521](https://github.com/Drako01/persistivo/actions/runs/46737167521) PASS.
- RF-19/24/25/26/30/31/37/39/43 partial: strict synthetic-only assertion DSL, deterministic in-memory mutation scenarios, row count/identity/value preservation, null/empty/duplicate/FK/range/backfill checks, integer aggregate reconciliation, status transition, fail-closed partial simulation, redacted digest-bound summary, CLI and central three-locale workflow; good/regressed fixtures and tests. Assertion verdict is limited to in-memory simulation; database and release remain INCONCLUSIVE. No live runner, rollback, recovery or real M4 gate closure. Candidate NOT RUN.

### Verified PR #15 and synthetic recovery candidate

- PR #15 head `f49c5f97849382b4e15171569a037957b7707ece`, merged main `6e048ed83aea0201e71e707a3b1751951ab25d75`, [PR Quality 46737763076](https://github.com/Drako01/persistivo/actions/runs/46737763076) success; [main Quality 46737920799](https://github.com/Drako01/persistivo/actions/runs/46737920799) frozen install, typecheck and tests PASS on Ubuntu/Windows/macOS.
- RF-24–31/37/39/43 partial: strict synthetic recovery contract, explicit down/forward paths, modeled transaction rollback, independent in-memory restore copy, exact identity/value comparison, fixed legacy/new projections, failure injection and unknown outcome blocking, shared assertions, digest-bound redacted CLI and three-locale central panel. Seven scenarios and negative tests. Candidate NOT RUN at authoring; real PostgreSQL, actual schema/DDL, runtime isolation, backup tooling, real consumers and host E2E remain pending. No RF or M3/M4 gate closed.

- PR #16 initial head `e64180cf9751ce5ef034d70159bbc7d934b83667`, [Quality 46738860486](https://github.com/Drako01/persistivo/actions/runs/46738860486): Ubuntu frozen install/typecheck PASS, 327/328 tests PASS; the disabled-action test expected 11 instead of 12. Correction derives count from the operation allowlist and checks every action explicitly; no gate skipped. Corrected candidate NOT RUN at authoring.

### Verified PR #16 and local PostgreSQL qualification candidate

- PR #16 head `d18ce8bf2a144ba85563ed654f07e161a05ed66f`, merged main `d7d5b328be99c46fe9fa0c9cf294ad59181df628`, [PR Quality 46739017504](https://github.com/Drako01/persistivo/actions/runs/46739017504) and [main Quality 46739157878](https://github.com/Drako01/persistivo/actions/runs/46739157878) PASS on Ubuntu/Windows/macOS; Ubuntu 328/328 tests.
- RF-16–18/20–22/24–27/37/39/43 partial candidate: read-only local Linux Docker preflight, strict pinned PostgreSQL 16 image, daemon and container inspection, bounded fixed-argv transport, exact two-stage interactive approval, temporary owned container and fixed synthetic SQL qualification, live mount/network/process/cgroup checks, transaction rollback and backfill observations, exact-ID cleanup, redacted CLI and central preflight. Runtime candidate NOT RUN against Docker; mocked tests are not runtime qualification. Imported migrations, external sources, other engine versions, real host UX, physical restore, persistent journal and production/release gates remain blocked.

### Verified PR #17 and durable runtime evidence candidate

- PR #17 head `f1c050e50043826e004554ab9004eb63e182caaf`, merged main `c38f7d86fb361ba390829c9b1106b93332c0afe3`, [PR Quality 46740756347](https://github.com/Drako01/persistivo/actions/runs/46740756347) and [main Quality 46740922010](https://github.com/Drako01/persistivo/actions/runs/46740922010) PASS on Ubuntu/Windows/macOS; Ubuntu 378/378 tests.
- RF-18/20–23/25/29/31/33/35/37/39/43 partial: per-statement exact byte hashes and UTF-16 locations, multi-read manifest consistency and revalidation, immutable sequential local checkpoints with linked SHA-256 and strict replay, pre-mutation persistence, explicit interrupted-run review, fixed PostgreSQL catalog counts, constraint failure/subtransaction rollback and explicit compensation, CLI and localized central read-only workflows. Candidate NOT RUN at authoring. Real Docker/PostgreSQL qualification, imported migration execution, independent physical restore, automatic crash cleanup/resume, retention and production/release gates remain pending.

### Verified PR #18 and backup/evidence history candidate

- PR #18 head `b8f22d301869cd971d421cedfd603764500b49ca`, merged main `7fa379e1f3e579858c2fc1729a022b29a57ce3a1`, [PR Quality 46741996500](https://github.com/Drako01/persistivo/actions/runs/46741996500) and [main Quality 46742214293](https://github.com/Drako01/persistivo/actions/runs/46742214293) PASS on Ubuntu/Windows/macOS; Ubuntu 407/407 tests.
- RF-21/23/25/28/33–37/39/43 partial: fixed PostgreSQL logical archive/restore in distinct database within same owned container, exact approved argv, data/schema checks, journal v2 with v1 read compatibility, immutable terminal evidence bound to journal, strict check reconciliation, local bounded history, corruption/residual detection, comparison and JSON/Markdown/JUnit with mandatory inconclusive release gate, central three-locale review. Candidate NOT RUN at authoring. Independent second container restore, real PostgreSQL qualification, imported migrations, automatic retention/cleanup/resume and production/release gates remain pending.

### Verified PR #19 and independent recovery candidate

- PR #19 head `b4982626348c3744c3ac6d846569048b6f7cc3e9`, merged main `cc461df94ca3fbcd6dcbaf4da064ee5c157fd0d9`, [PR Quality 46742940913](https://github.com/Drako01/persistivo/actions/runs/46742940913) and [main Quality 46743113846](https://github.com/Drako01/persistivo/actions/runs/46743113846) PASS on Ubuntu/Windows/macOS; Ubuntu 417/417 tests.
- RF-16–18/20–23/25/28/31/33/35/37/39/43 partial: independent two-container fixed synthetic recovery candidate, combined resource budget, separate ownership, network/PID/IPC/mount namespace comparison, bounded in-memory archive transfer and SHA-256 verification, exact fixture snapshot comparison, two-stage approval, independent checkpoint chain, per-target cleanup risk, offline CLI and three-locale central review. Candidate NOT RUN against Docker. Added separate actual PostgreSQL 16 SQL semantics test on Linux CI, not Docker isolation attestation. Imported SQL, crash cleanup authority, physical restore, real extension host and release gates remain pending.

- PR #20 initial head `c8ef3323e6015d70e597782f95ccef037e6db5b6`, [Quality 46744344669](https://github.com/Drako01/persistivo/actions/runs/46744344669): Ubuntu typecheck PASS, 432/435 tests PASS; three cleanup assertions failed because the fake Docker transport parsed `rm -f ID` as target `-f`. Correct mock to match exact real argv without weakening runtime controls; corrected candidate NOT RUN at authoring.

- PR #20 head `35821bb5ed57a244914732ee92d0127b8591b85f`, [Quality 46744516158](https://github.com/Drako01/persistivo/actions/runs/46744516158): Ubuntu typecheck and 435/435 tests PASS; actual SQL smoke blocked by missing PostgreSQL 16 `initdb` (ENOENT). Pin Linux runner to Ubuntu 24.04 while preserving required matrix check name, explicitly install server/client 16 via distribution packages. No skip; new candidate NOT RUN at authoring.

### Verified PR #20 and typed migration safety candidate

- PR #20 head `55d243ae35b5f9807e0307e99a4a4c9014243938`, merged main `b06957bcd40dcca06e168846f1cf62b74c73009b`, [PR Quality 46744702722](https://github.com/Drako01/persistivo/actions/runs/46744702722) and [main Quality 46744909166](https://github.com/Drako01/persistivo/actions/runs/46744909166) PASS on Ubuntu/Windows/macOS. Ubuntu PR 435/435 tests, PostgreSQL 16.16 fixed SQL and independent local cluster restore PASS. Docker NOT RUN.
- RF-20–21/24–27/29–32/33/37/39/43 partial: strict typed synthetic migration contract, 15 fixed operations, state transition and precondition planner, deterministic group SQL hashes, exact snapshots, transaction outcome classification, expected constraint error, rollback and commit comparisons, fixed real lock contention smoke, CLI and central three-locale planning. New candidate NOT RUN at authoring. Typed workspace plans remain offline; the actual smoke uses only hardcoded fixture program. Docker, arbitrary SQL, host E2E and release gates remain open.

### Verified PR #21 and durable typed runtime candidate

- PR #21 head `c20fca80cf9c57fc70006198851d21bd11110ccd`, merged main `eb7199cb0624b27180d373c905df4bce50b07b02`, [PR Quality 46745933770](https://github.com/Drako01/persistivo/actions/runs/46745933770) and [main Quality 46746127635](https://github.com/Drako01/persistivo/actions/runs/46746127635) PASS on Ubuntu/Windows/macOS. PR Ubuntu 478/478 tests and PostgreSQL 16.16 six fixed groups, rollback, lock timeout and independent cluster restore PASS.
- RF-20–23/25/32/33/35/37/39/40/43 partial candidate: append-only typed group intent/observation journal, exact program/parent binding, no retry after unknown, optional explicit owned Docker fixed typed fixture integration with dual approval, CLI and central three-locale review; fixed SQL capture repair and real metadata-only role negative privilege tests on private CI cluster. Candidate NOT RUN at authoring. Docker real isolation, imported SQL, external source connector and actual Extension Host UX still unqualified.

### Verified PR #22 and framework/evidence workbench candidate

- PR #22 head `97c76d4aef0fd4bc906f5bd5c3c5a019a8790002`, merged main `02eb38ff3047631a94a4f8855e6ce379e57fd369`, [PR Quality 46747074454](https://github.com/Drako01/persistivo/actions/runs/46747074454) and [main Quality 46747242013](https://github.com/Drako01/persistivo/actions/runs/46747242013) PASS on Ubuntu/Windows/macOS; Ubuntu PR 487/487 and PostgreSQL 16.16 metadata-only role, catalog capture/import, six privilege-denial probes, typed journal and fixed restore PASS.
- RF-02/13/14/33/34/37/38/39/41–43 partial candidate: seven explicit SQL-export framework profiles, exact source hashes and bounded path traversal checks, declared dependency graph, raw/native ledger reconciliation, versioned redacted ecosystem evidence envelope and import/compare, five CLI commands, grouped central workbench with three locales, fixtures and regression tests. Candidate NOT RUN at authoring. Native tool invocation/format ingestion, other-extension consumption contracts, external source, real Docker and Extension Host, other engines and release remain unqualified.

### Verified PR #23 and native/release engineering candidate

- PR #23 head `b3fb9eecf01d69d188eb36cdd7cdedab38578686`, merged main `3ed8087687e92dc962a55f36e6aeb194d7929337`, [PR Quality 46748350499](https://github.com/Drako01/persistivo/actions/runs/46748350499) and [main Quality 46748596408](https://github.com/Drako01/persistivo/actions/runs/46748596408) completed SUCCESS. PR jobs offline-core Ubuntu, Windows and macOS verified SUCCESS. Candidate matrix NOT RUN at authoring.
- RF-01/02/13/14/34/35/37/38/39/41/43 and RNF-11/12 partial: explicit native Flyway/Prisma/golang-migrate SQL selection; strict Liquibase native JSON SQL-file changesets; exact draft manifests; native Flyway/Prisma ledger projections; static version/digest comparison across disjoint project roots; conservative retention preview; four localized central actions; VSIX packaging/inspection candidate with packaged-file CycloneDX and SHA-256; positive/negative regression tests. See [NATIVE_RELEASE_ENGINEERING](NATIVE_RELEASE_ENGINEERING.md). No RF/RNF closed. Docker, actual Extension Host, VSIX package/install, consumer interoperability, runtime per-statement observation, other engines, deletion, signed provenance and release remain NOT RUN/unqualified. No publication.

### Verified PR #24 and runtime/product qualification candidate

- PR #24 head `63ef2b54fbaf6e3205fd6042cd06314413f4faaf`, merged main `1483e90215ece05dee3df6e09368cbdae097f5bd`, [PR Quality 46750174376](https://github.com/Drako01/persistivo/actions/runs/46750174376) and [main Quality 46750401808](https://github.com/Drako01/persistivo/actions/runs/46750401808) completed SUCCESS. PR Ubuntu 556/556 tests and PostgreSQL 16.16 fixed SQL, logical archive and independent private cluster restore PASS; Windows/macOS jobs SUCCESS.
- RF-02/13/18–23/25–29/31/33–35/37–43, RNF-01/06/07/11/12 partial candidate: immutable per-statement fixed program journal with persistent psql session and exact snapshots, actual private PostgreSQL smoke and disconnect rollback candidate, native Goose Up/Down and Go Migrate/Alembic/TypeORM metadata state, explicit redacted review removal, six-consumer evidence bundle, five central localized workflows, combined interactive Docker runtime/typed/independent recovery suite, exact installed VSIX inventory and real host smoke tooling. See [PRODUCT_QUALIFICATION](PRODUCT_QUALIFICATION.md). Candidate NOT RUN at authoring. No RF/RNF closed. Real Docker, installed VSIX and Extension Host, user-supplied SQL, general framework semantics, consumer interoperability, full runtime retention, other engines, signed provenance and release acceptance remain unqualified. No publication.

### Verified PR #25 and qualification hardening candidate

- PR #25 head `99e26387325817a9660dd67a74465afc6faac0a9`, merged main `094a537b22fe22ade95a0b21e0bac191b8681503`, [PR Quality 46752512507](https://github.com/Drako01/persistivo/actions/runs/46752512507) and [main Quality 46752696180](https://github.com/Drako01/persistivo/actions/runs/46752696180) completed SUCCESS. All three PR matrix jobs passed. PR Ubuntu 599/599 tests; PostgreSQL 16.16 private cluster fixed program 59 steps, 118 records, seven snapshots, SQLSTATE 23502, real disconnect rollback and independent cluster restore PASS. Docker NOT RUN.
- RF-01/02/06/13–15/18/20–23/33–43 and RNF-01/02/03/04/06/07/09–12 partial candidate: full source-set digest revalidation; strict exact-scope risk policy; shared bounded persistent psql transport and parent-bound per-statement Docker mode; native revision dependency sorting and Liquibase ledger; unified journal history, comparison/reporting; fail-closed dossier preparation/review; portfolio review; eight localized central actions; measured full-budget synthetic benchmark and native core coverage; exact build-to-VSIX inventory and stricter manifests. See [RELEASE_DOSSIER](RELEASE_DOSSIER.md). Candidate CI NOT RUN at authoring. No RF/RNF closed. Real Docker/VSIX/host, 80% branch and timing threshold, actual accessibility, source connector, arbitrary SQL, additional engines, signed provenance and publication remain independently gated.

- Initial PR #26 run [46755695708](https://github.com/Drako01/persistivo/actions/runs/46755695708), Ubuntu: 664 PASS / 1 FAIL (legacy test expected four central operation groups; new release group makes five). The test is corrected to assert exact five group identities, rendered group count and every operation once. No runtime or trust gate changed. This initial run is not acceptance evidence for the candidate. Reported core coverage: lines 98.52%, branches 91.85%, functions 99.20%; one synthetic 5 MiB / 100-file / 2000-statement discovery sample 555.99 ms, target 5000 ms, Linux x64 Node 22.16.0, 4 logical CPUs. New CI pending.

## Active PostgreSQL workspace increment — 2026-12-01

Partial / NOT RUN: source-bound offline recovery review via `workspace-review ROOT CONFIG RUNID`; verifies journal against a rebuilt plan and rechecks source identity, classifies recovery next steps without granting replay authority. New positive/negative tests added, not executed in this session. No change to acceptance statuses. See [CONTINUITY_STATE](CONTINUITY_STATE.md).

## PostgreSQL workspace Docker candidate — 2026-12-01

Introduces interactive owned-container rehearsal for the restricted workspace DDL subset. Both provisioning and execution approvals include the exact source-bound manifest, compiled statements, fixed setup, role probe, snapshot and recovery policy. Reuses the qualified-candidate isolation/ownership/budget checks. Dedicated LOGIN role, no inherited memberships, public/temp/database CREATE denied, fixed search_path; rechecks role and source before statements. Immutable child journal bound to parent execution/target/config and offline bound review. Empty baseline and final catalog snapshot compare exact columns, types, nullability, single-column primary/unique constraints and explicit ordered indexes; evidence exports hashes only. Partial/unknown results stop; no automatic resume. Existing fixed rollback/backfill/backup/restore fixtures retained. Workspace-specific DML/backfills, down/forward recovery, independent workspace restore, live external metadata connector/SecretStorage and full UI wiring remain open. Docker/CI evidence not yet run in this session; no qualification promotion.

## PostgreSQL completion branch — 2026-12-01

PR #27 merged at `b2168dd8ae2fbac48bef732192cee982ffb6509e`. New branch `feat/postgresql-runtime-completion` remains unsubmitted until the entire package scope is implemented. This increment adds bounded synthetic integer/boolean/null INSERT and NULL-only backfill, deterministic state simulation, nullability/unique constraints and exact redacted row multiset verification, source-bound data hashes, runtime integration and tests. No tests executed in this session; no RF/RNF promotion. Pending transactional/down/forward recovery, independent workspace backup/restore, lock observations and live metadata-only connector with credential/TLS/DNS security. No Multi-Engine work.

## Atomic workspace increment (2026-12-01)

Source-bound plan v3 includes fixed BEGIN/COMMIT steps and journals both boundaries. A missing commit acknowledgement cannot pass. Bounded per-statement timings, aggregate owned-role lock observations and post-close empty-baseline rollback verification are included; cancelled or unreachable targets remain unverified. Real private-cluster smoke extended with disconnect rollback and schema/data checks. Tests added but not executed here (GitHub DNS, no Docker/psql). No new RF/RNF closed. Pending explicit down/forward rehearsal, independent backup/restore and external metadata-only credential/TLS/DNS integration. No PR until package complete.

## Explicit recovery stage increment — 2026-12-01

Added bounded primary-key update/delete and empty-table drop, explicit down/forward files with hash-bound stage plans, exact prior migration schema/data comparison and final restoration comparison. Docker runtime approvals include all stage plans; separate atomic child journals, verified baseline and post-stage evidence; stop on any failure without replay. CLI workspace-recovery-plan and optional recovery selection in Docker harness. Tests added; not executed. No RF/RNF closed. Independent workspace backup/restore and external metadata-only credentials/TLS/DNS still pending. Do not open PR yet.

## Independent workspace recovery increment — 2026-12-01

Extended existing two-container approved recovery runtime with source-bound workspace transaction, restricted origin role, schema-only scope for pg_dump (schema and data), bounded archive transfer/digest, destination-only pg_restore under restricted role with temporary CREATE privilege revoked, exact schema and row verification, parent and child artifacts and optional WORKSPACE_CONFIG in qualify-independent harness. Tests added, not executed; independent Docker accreditation remains pending. External metadata-only connector and credential/TLS/DNS controls still pending. No PR yet.

## Live metadata source candidate — 2026-12-01

Added an explicit PostgreSQL 16 metadata-only psql connector: exact profile, separately approved DNS and connection, pinned address and CA/client hashes, verify-full TLS, bounded program, effective role/catalog privilege checks in the same read-only transaction, ephemeral private passfile, no business rows or arbitrary SQL, redacted summary and opt-in local raw preview. VS Code command uses workspace trust, native prompts, cancellation and SecretStorage with opt-in store/replace/forget. Tests added; external TLS/permissions and host execution not run. Linux/macOS client must be root-owned and not group/world writable; Windows requires explicit hash and canonical executable path. No RF/RNF promotion. No publication.

## Cancellation and durable recovery review increment — 2026-12-01

Added in-flight cancellation to owned psql sessions, bounded abort watcher and explicit uncertain outcomes; never continue to COMMIT after cancellation. Offline recovery review includes commit acknowledgement/uncertainty, stage-bound journal review and independent origin/approval/config binding with archive and cleanup checks. CLI exposes workspace-recovery-review and workspace-independent-review. Tests added and old host mock adjusted for new command. No tests executed yet; no RF/RNF promotion.

### PostgreSQL Productive Runtime completion candidate — 2026-12-01

Implemented bounded DML, atomic/segmented concurrent index execution, partial durability evidence, authored down/forward plans, independent workspace backup/restore, bounded in-flight cancellation and lock observations, live TLS metadata-only source with SecretStorage, private-receipt ownership recovery, Control Center integration and private PostgreSQL 16 smoke fixtures. Exact candidate qualification remains NOT RUN: direct Git/Docker/PostgreSQL unavailable in authoring environment. No RF/RNF marked complete; unsupported SQL and platforms remain blocked. See CONTINUITY_STATE.md and PRODUCT_QUALIFICATION.md. No next engine or publication.

### PostgreSQL completion — verified branch CI, 2026-12-02 UTC (2026-12-01 Argentina)

- Exact tested code SHA: `d2456874c45ca0f6c6888e08b7351b4ade040029`; [Quality run 46775161678](https://github.com/Drako01/persistivo/actions/runs/46775161678), Node 22.16.0, frozen pnpm install and typecheck PASS on Ubuntu, Windows and macOS.
- Tests: Ubuntu 747 PASS / 0 FAIL; Windows and macOS 746 PASS / 0 FAIL / 1 Linux-only ownership receipt test skipped per platform. Core coverage: lines 98.53%, branches 91.56%, functions 98.39%.
- Real private PostgreSQL 16.16 on Ubuntu: rollback on disconnect, per-statement journal, down/forward exact catalog and data, partial concurrent index failure, restricted role, independent cluster restore and actual loopback TLS metadata-only/denial tests PASS.
- This qualifies the tested code and private-cluster integration, not Docker isolation/provisioning end-to-end, real Extension Host / installed VSIX, or production release. Those remain NOT RUN; PRODUCTION_GO=NO. RF/RNF statuses are not promoted without their complete evidence.
- Branch-specific Quality push trigger allows pre-PR testing; original required check names and protections unchanged. No next engine until owner-approved qualification boundary.

### PR #29 — multi-engine acceptance evidence

[Capability-by-engine matrix](MULTI_ENGINE_QUALIFICATION.md) maps code, tests, limitations and evidence. Checkpoint 725390b373c5f6533a33e671b927e053a3d1d2c5 / [Quality 46792168721](https://github.com/Drako01/persistivo/actions/runs/46792168721) passed required jobs and positive real-engine integrations. Expanded WAL test initially failed; fix and subsequent new real TLS/negative qualification are not declared PASS until exact HEAD results. See [continuity](CONTINUITY_STATE.md). RF/RNF gates remain open until complete acceptance; no changed thresholds or owner-only local accreditation claim.

## Package 2/5 — Multi-Engine Architecture (PR #29)

See [MULTI_ENGINE_QUALIFICATION](MULTI_ENGINE_QUALIFICATION.md) for per-engine and A–J implementation/evidence traceability, explicit capability limits and owner-only gates.

[Quality 46794700686](https://github.com/Drako01/persistivo/actions/runs/46794700686), exact code SHA `16403671f69c4f9c096d01e8e9c94f8045b27d75`: SUCCESS on Ubuntu, macOS, Windows. Ubuntu 776 passed, 0 failed, 0 skipped; Core lines 97.65%, branches 90.03%, functions 97.39%. Frozen install, typecheck, build, tests, coverage gate, benchmark and real PostgreSQL/MySQL/MariaDB harnesses passed. Native SQLite tests ran in the matrix. Real MySQL 8.4.4 and MariaDB 11.4.5 TLS metadata-only tests passed with pinned IP/CA/client, least privilege and denial checks. [Quality 46794300093](https://github.com/Drako01/persistivo/actions/runs/46794300093) also succeeded with real server disconnection, no replay and owned cleanup.

Code checkpoint `6ce9c220d3c9b9cab593516fbe8412a62f981aed`: [Quality 46795096928](https://github.com/Drako01/persistivo/actions/runs/46795096928). This is the final expanded code qualification (including native lock contention and localized failure taxonomy). Consult the actual run conclusion; do not infer PASS from its existence. The documentation-only successor must also satisfy the required matrix before integration.

Owner-only gates remain NOT RUN: actual owner-host Docker configuration, actual VS Code Extension Host interaction and installed VSIX. No production readiness or release certification follows from CI; PRODUCTION_GO=NO.

## Package 3/5 — Complete Product Experience (PR #30 candidate)

Base: PR #29 merged, main `6e0f467a25b2b136d0f1a52064f3efaf5fb425df`. Active branch `feat/complete-product-experience-30`. Code checkpoint `66aa5922dd746ea41a05e7231db48c954319531d`.

- Nine localized Control Center sections, intent-based navigation, bounded search and remembered view/filter/project, contextual guidance and one central panel.
- Guided four-engine offline onboarding, shared config parser, explicit create-only publication of reviewed `persistivo-engine.json`, native project picker and language setting. Source credentials remain in SecretStorage; no credentials cross the webview bridge.
- Bounded engine-aware projections for migration files, static risks, dependency edges, catalogs/drift, ledger, capabilities, planned stages/invariants and local runtime/compare/history. Native evidence and approval review remain available. Source navigation uses a nonce-scoped row index, exact path/hash/byte verification and unchanged native editor content.
- Real persisted runtime checkpoint count/phase for PostgreSQL, MySQL, MariaDB and SQLite; cancellation exclusion remains active until cleanup settles; explicit residual warning and digest-bound redacted archive removal; no automatic source writes, replay or retention deletion.
- Tests added: product navigation/experience, progress, config publication, finding source, host cancellation. Actual VS Code host harness expanded to exercise the public Activity Bar container command. Reference: Vivativo README and interaction model; comparative real screenshot review is not accredited.

Required verification: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, coverage gate, benchmark and existing real-engine harnesses via Quality CI. Final checkpoint [Quality 46891221038](https://github.com/Drako01/persistivo/actions/runs/46891221038) pending at this checkpoint; do not infer success. Earlier candidate 46889553805 had one new fixture filename error, corrected; subsequent runs superseded. Real host pointer click, end-to-end UI operations, keyboard/focus, zoom, theme/contrast, comparative screenshots, installed VSIX and owner-host Docker remain NOT RUN. No RF/RNF promotion, no production release, no next package; PRODUCTION_GO=NO. See [PRODUCT_EXPERIENCE](PRODUCT_EXPERIENCE.md).

## Complete Product Experience — consolidated implementation checkpoint

Code checkpoint: `1b4da59e61b832c23be657fd20b6dcce0deb0c7c`. Branch `feat/complete-product-experience-30`. The owner requested consolidated validation after implementation rather than per-increment validation.

- Project-bound nine-section result navigation, search, keyboard focus restoration, editor-edit invalidation, explicit environment and next-action labels; no sidebar dashboard.
- Four-engine onboarding, exact config binding and conflict detection; reviewed create-only configuration, configured-project command, project picker, language preference, offline SecretStorage management and hash-bound archive removal.
- PostgreSQL catalog and drift components, imported/live read-only catalog projection; relational and framework dependency graphs with accessible table alternative; static risk totals and exact SQL source navigation, including framework exports; migration baseline differences and ledger review.
- Runtime phase and checkpoint progress, cancellation exclusion and residual notice; plans, synthetic integrity checks, recovery snapshots, journal/history drilldown, comparison and native evidence formats. All display-summary exports remain release INCONCLUSIVE and non-executable.
- Tests for domain projection, project configuration, native source capabilities, history, credential scope, host flows, client syntax and view isolation. Real host and installed harnesses now create an isolated SQLite fixture and invoke actual offline analysis through the public command. Workspace trust is disabled only in the temporary smoke-test instance; production Workspace Trust checks remain unchanged.

Validation commands: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage:gate`, `pnpm test:benchmark`; required Quality matrix and existing engine harnesses. Previous complete baseline [Quality 46891382913](https://github.com/Drako01/persistivo/actions/runs/46891382913) at `0fbd88910b9806f6314b8b8a424296915a8f745c` passed all three platforms. Subsequent candidate typecheck failure was a widened history discriminator; fixed at `c88e72cf125b90e5a76f4047bf03817b7012d7ea`. Final code run [Quality 46898516020](https://github.com/Drako01/persistivo/actions/runs/46898516020) was in progress at checkpoint; not claimed PASS. Documentation successor must pass required CI as well. Owner-local real Extension Host/installed VSIX, Docker and visual/accessibility acceptance remain NOT RUN. Do not certify 100% functional acceptance or production readiness without evidence. PRODUCTION_GO=NO. No package #31 or scheduled automation.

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


## M3 — integración acumulativa posterior (2026-12-03)

Rama `feat/m3-isolated-rehearsal-030`. Checkpoint previo a la actualización de documentación: `c17e7f69adccaabdf2d332cc3fb6462ca49f170f`. Desde 00b76d03 se incorporaron: binding de plan y orden observado; revalidación de fuente SQLite y publicación atómica; reconciliación PostgreSQL de snapshots y journal; cancelación de transporte; intent/result de cleanup aprobado; probes de constraints; snapshots fallidos persistidos; riesgos y estados en Control Center; CLI con challenge exacto; entrypoints de operador unificados; ENOSPC y harness real de interrupción post-provisioning para PostgreSQL/MySQL/MariaDB. La actualización posterior incluye correcciones al harness y documentación. Consultar HEAD exacto antes de validar.

Las nuevas suites y harnesses están escritos pero NOT_RUN en este HEAD. No se transfiere el PASS del owner sobre el checkpoint anterior. No se afirma cierre integral de RF-16–23: falta demostrar cobertura completa de fallos durante create (antes de receipt final), equivalencia de los entrypoints y comportamiento instalado de Control Center. Windows interrupted cleanup sigue bloqueado por diseño. No se publicó 0.3.0, no se abrió PR ni se cambió manifest. No solicitar otra validación parcial al owner.

M3_CODE_COMPLETE=NO; M3_IMPLEMENTATION_COMPLETE=NO; QUALIFICATION_GO=NO; RELEASE_CANDIDATE_READY_FOR_QUALIFICATION=NO; PRODUCTION_GO=NO; PUBLICATION_AUTHORIZED=NO.


## M3 — candidato 0.3.0 para calificación del owner

Checkpoint de código `8d8f4a3b895be494f211cf628f72fe62226b07d9`, rama `feat/m3-isolated-rehearsal-030`. El alcance de implementación RF-16 a RF-23 se encuentra incorporado en la rama; matriz de trazabilidad y límites en [contratos M3](M3_ISOLATED_REHEARSAL.md). El manifest candidato es 0.3.0 y la aceptación queda pendiente. Las casillas de aceptación de RF y M3.G permanecen sin marcar porque no se ha ejecutado la calificación sobre este candidato. Los registros de checkpoints anteriores son históricos, no el estado vigente. No hay PR, merge ni publicación. Instrucciones: [M3-CANDIDATE.md](tests/M3-CANDIDATE.md).

## M3 — calificación local aceptada (0.3.0)

RF-16–23: subset implementado y sometido a calificación local integral Windows/WSL más revalidación TLS/VSIX. M3.G local PASS. Referencia del candidato funcional y evidencias: [CONTINUITY_STATE.md](CONTINUITY_STATE.md). Las entradas anteriores NOT_RUN y pendientes son históricas. Se autoriza PR con AutoMerge condicionado a CI obligatorio; publicación todavía pendiente. Los límites funcionales del subset y el bloqueo de cleanup Windows interrumpido permanecen vigentes. No se declara producción general ni soporte ilimitado de SQL.

### M10 additional acceptance — 1.0.0

| ID | Status | Requirement |
| --- | --- | --- |
| RF-47 | Parcial / NOT RUN | Multi-engine portfolio, policy, evolution |
| RF-48 | Parcial / NOT RUN | Environment comparisons, regression, impact and review-only remediation |
| RF-49 | Parcial / NOT RUN | Policy gates, versioned API and exports |
| RF-50 | Parcial | Local MCP stdio and actual Harness host qualification. 1.1.0: kit server `dist/mcp.mjs` tested over real stdio (`tests/mcp-kit.test.mjs`) and from the installed package (`run-installed-smoke.mjs`); ArmotuSitio IDE acceptance pending |

No change to existing release gates. The single 1.0.0 delivery requires all agreed criteria.


### M9 candidate update — RF-45/46

See [continuity](CONTINUITY_STATE.md) and the independent [SQL Server](M9_SQLSERVER_RFC.md) / [MongoDB](M9_MONGODB_RFC.md) contracts. Candidate code and tests are present for the new scope; exact-head verification NOT_RUN. No new acceptance gate is marked PASS. No partial PR.


### Implementación acumulativa 1.0.0 — código c0267ae

RF-41/43: fases Flyway repeatable incluidas sin inferir down, ledger nativo de reruns y selección vinculada; RF-45/46: historial M9 paginado y revisión de journal, riesgos de transición de validators e índices MongoDB, proyecciones de aprobación/entorno. RF-47/48: clasificación de regresiones por cobertura, dependencias desconocidas e impacto. M8: aceptación verifica hashes exactos de los siete consumidores y evidencia TLS M9. Se incorporan regresiones; validación local reservada al owner, NOT_RUN. No se altera el alcance de salida, no se certifica CODE_COMPLETE ni se solicita validación intermedia. Sin PR ni release parcial.


### Continuity — M6 phase dependency integration (2026-12-04)

Framework phase review now combines declared and SQL-derived forward dependencies and reviews Down exports in reverse order with an explicitly unknown baseline. Missing Down exports and uncertain parser scope are represented as unknown; no rollback or execution authority is inferred. Control Center exposes the phase-specific results. Regression written; exact-head execution NOT_RUN. CODE_COMPLETE=NO; all existing qualification and publication requirements remain in force.

### RF-47–50 / RNF-04 — exact enterprise observation and transport attribution

Historical missing dependencies now block the exact observation where they are present, even when repaired later; epoch violations remain deduplicated. Incompatible environment versions retain scope and both capture timestamps in JSON, Markdown and the localized Control Center. MCP validates optional initialization, ping and tool metadata without breaking the minimal legacy handshake, and bounds the serialized wire response rather than the unescaped report alone. Regression tests written, NOT_RUN. No change to execution or release authority; CODE_COMPLETE remains NO. Baseline a373ad0bc328e5419e78fc6b1be3c3c94919030e.

### RF-41.3/41.4 / RF-45.2 — exact phase coordinates and multi-target dependency review

Goose native sections now retain the parser's exact offsets, reused by both discovery and explicit phase review (including CRLF and indented directives). T-SQL dependency review observes every bounded DROP TABLE target, including the exact IF EXISTS form, rejects ambiguous lists without partially invalidating known definitions, and enforces the source limit before constructing line offsets. Tests written, owner execution NOT_RUN; no new execution authority or acceptance. Baseline 055f87410f5c2b347272748ba93b0c17ba76f0fb.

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

### RF-45.2 / RNF-04 — broader fixed SQL Server catalog metadata

The catalog-only source program now includes type schema, identity seed/increment (not current value), computed column definition/persistence, generated/hidden columns, temporal history identity, index options and replication flags. Left joins retain index headers where no ordinary column is exposed. All raw metadata stays inside the redacted normalization boundary. Component grouping uses indexed table lookup and set membership instead of repeated global scans. Regression written; native server verification and full validation NOT_RUN. Baseline be607293ea5131502251bc8e287ff3784d70b397. No execution or release authority.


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

