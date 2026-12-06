# Changelog

## [1.1.0] — 2026-12-06

- Add an MCP server for AI agents (`dist/mcp.mjs`, built with `@armotusitio/mcp-kit`). ArmotuSitio IDE finds it from the `armotusitio.mcp` declaration of the installed extension, without setup. It offers `persistivo_analyze_migrations` (offline analysis of one migration folder) and the existing `persistivo_enterprise_review` and `persistivo_enterprise_gate`, all read-only, local and without database access. The `mcp-stdio ROOT` server is unchanged.
- The build inventory requires the three server files (`dist/mcp.mjs`, `dist/mcp-tools.json`, `dist/mcp-licenses.txt`) in a new candidate, and the VSIX inspector accepts them by exact name only, so earlier releases still inspect; the license texts of the bundled packages ship in `dist/mcp-licenses.txt`.
- The installed-package smoke test starts the installed server over stdio and checks its tools against its manifest.

## [1.0.1] — 2026-12-05

- Verify Marketplace and Open VSX distribution over the exact package bytes the registry sends: Marketplace gzip transfers are hashed after bounded decompression, the Open VSX Eclipse content host is trusted exactly, and the default transport never decodes silently.
- Bind the installed upgrade fixture to the published prior release derived from its own VSIX instead of fixed versions; one shared release-version module backs the release plan, upgrade and verification checks.
- Local qualification runners record per-stage evidence keyed by the stage function, environment fingerprint and committed input blobs. A rerun resumes after a failed stage, and a new commit reruns only the stages its changes can affect; `--fresh` ignores all records.
- Run the M3–M5 relational lanes and MySQL/MariaDB TLS sources concurrently, then the M9 SQL Server and MongoDB fixtures as a second group so fixed rehearsal and readiness deadlines hold, and run the full test suite once with the coverage gate instead of three times.
- Check native clients (including `mysql` resolving to the MariaDB client), Docker images, the prior VSIX and contract consumer dependencies before any long stage.
- Update the README release section for the published 1.0 line.

## [1.0.0] — 2026-12-05

- Add six-engine deterministic demo preview, create-only publication and read-only verification; integrate source, credentials and capability review in onboarding.
- Harden typed SQL Server grammar and nested MongoDB array observations; share exact-byte/workspace-bound Enterprise policy publication across CLI and editor.

- Add localized framework onboarding, workspace- and source-bound CLI/editor publication, and Prisma provider-lock review.
- Add typed T-SQL data observations, per-index MongoDB drift and dependency evolution, historical enterprise policy observations, strict native output decoding and MCP lifecycle guards.
- Bind local qualification logs to exact verified VSIX bytes and reject contradictory evidence; retain owner and CI gates.

- Add isolated MongoDB single-node replica DML transaction probes, topology-bound journal and independent restore, and redacted document evolution policy.
- Extend Liquibase JSON/XML/YAML and Goose native phase review across four relational dialects; share seven native framework ledger contracts with SQL Server.

- Expand the owner-authorized scope to M6–M10 in one cumulative delivery; SQL Server and MongoDB require independent implementation and qualification.
- Add bounded SQL Server batch review and declared MongoDB metadata comparison; these commands are offline, nonexecutable and unverified.
- Add scoped ecosystem exchange and reviewed framework manifest creation, native Vinculivo and opt-in Probato SARIF export.
- Strengthen release asset integrity verification and installed extension lifecycle checks.
- Add candidate SQL Server Developer and MongoDB standalone owned synthetic rehearsal, journal review, cancellation, independently approved cleanup, and native backup/restore across distinct disposable targets.
- Add localized Control Center and CLI entry points and cumulative Windows/WSL qualification runners; all new engine qualification remains NOT_RUN.
- Fix MongoDB synthetic rehearsal and metadata programs that used top-level `await` under `mongosh --file`; programs now run inside one async function.
- Fix SQL Server Developer rehearsal startup: the official `sqlservr` file capability requires exactly `NET_BIND_SERVICE`; target and live isolation verify that single capability and nothing else.
- Fix MongoDB TLS metadata capture on Linux: mongosh cannot open a socket stdin, so the credential-free program runs from a private 0600 file and the password travels only through the child environment.
- Accept SQL Server 2025 (17.0) metadata sources. SQL Server 2022 for Linux cannot serve strict TDS 8.0. Owned rehearsal remains qualified on 2022 only, and one shared version grammar now backs all M9 contracts.
- Fix the SQL Server metadata least-privilege guard, which rejected the `VIEW SECURITY DEFINITION` and `VIEW PERFORMANCE DEFINITION` permissions that SQL Server 2022+ derives from `VIEW DEFINITION`.
- Fail the WSL runner at preflight when `mongosh` or ODBC `sqlcmd` 18 is missing instead of after the long matrices.
- Normalize the Windows drive letter spelling at every workspace guard so CLI, MCP and Harness paths match `realpath`.
- Prefix the WSL runner's os-release banner so it never collides with the unique `VERSION` acceptance marker.
- Qualified on `40fdecb`: full Windows, WSL and native contract validation PASS, upgrading from the official 0.5.0 VSIX, with owner, operator and visual acceptance.

## [0.5.0] — 2026-12-04

- Add canonical redacted evidence, explicit baseline comparison, conservative gates and bounded archives.
- Add M5 CLI review commands and Control Center views in three locales.
- Add journal timestamps, catalog component comparisons, semantic finding identities and a unified evidence selection workflow.
- Add scoped local quality policy, independent release dossier review, reproducible export removal and bounded run history.
- Add cross-engine golden digests, real-engine matrix assertions, archive concurrency and privacy canary tests.
- Record native cancellation without reclassifying historical interrupted runs as cancelled.
- Select archived baselines by exact digest, revalidate source and project bindings, and keep unauthenticated evidence fail-closed.
- Exercise cancellation, localized Control Center workflows and redacted diagnostics, including stale approvals and archive identity checks.
- Prepare the 0.5.0 candidate and Windows/WSL qualification scripts preserving M3/M4 regressions; Windows and WSL qualification passed on the same candidate SHA; official publication remains gated by exact-head CI.

## [0.4.0] — 2026-12-04

- Add typed, bounded integrity checks, canonical selected-value projections and exact aggregates.
- Bind relational phase checks, explicit idempotence and compensation to owned-run evidence.
- Add separately approved restore and compare post-restore invariants.
- Extend PostgreSQL workspace checks and add bounded real lock contention probes across supported engines.
- Add M4 fixture tests and Windows/WSL qualification scripts; owner incremental local qualification passed for the supported subset. Publication requires the exact PR Quality and installed VSIX gates.
- Add durable transfer evidence, negative restore scenarios, deterministic interruption and cancellable contention tests.
- Add external Contractivo report import and localized invariant/transfer details.
- Run Quality only before merge and reuse the qualified VSIX for publication.

## [0.3.0] — 2026-12-03

- Bind rehearsal evidence to the reviewed plan and observed statement order.
- Persist incomplete snapshots and separately approved cleanup attempts.
- Reconcile PostgreSQL evidence with exact journal chains; unify operator entrypoints.
- Add constraint rejection observations, cancellation, disk-full and abrupt provisioning regression coverage.

- Harden disposable rehearsal approvals, local reentry exclusion and provisioning intents.
- Extend journal lifecycle and owned cleanup observations while retaining historical journal review.
- Add deterministic commerce fixtures for SQLite, MySQL and MariaDB.
- Add explicit digest challenges for CLI rehearsals, including PostgreSQL workspace execution.
- Persist bounded per-stage schema snapshots and reconcile observed drift with M2.
- Separate opaque source and disposable authorities; exclude same-host concurrent processes.
- Persist per-resource private provisioning intents and recover exact nonce-bound targets only with fresh consent.
- Extend commerce fixtures to PostgreSQL and use native decimal checks on server engines.
- Bind PostgreSQL stage snapshots to statement journal chains and trace relational statements to source pointers.
- Add adversarial recovery, concurrency and tampering regressions.
- Add exact engine constraint codes, durable recovery of interrupted private receipts and source-linked migration evidence.
- Add a real PostgreSQL workspace service harness and one owner Docker qualification matrix for all three server engines.
- Qualify the supported rehearsal subset on Windows and WSL, including four real engines, interrupted provisioning, native TLS and installed VS Code 1.147.0/1.149.0. Publication remains conditional on required CI checks.

## [0.2.0] — 2026-12-03

- Add integrated offline risk, ledger, schema drift and dependency review for four engine profiles.
- Add scope-bound risk policies, strict and regression-only gates, and manual risk alternatives.
- Review seven native migration history projections without invoking native framework code.
- Compare declared PostgreSQL capture fingerprints, defaults, deferred constraints and index state.
- Add localized before/after catalog graphs, drift fields, filters and verified source navigation.
- Add directory-configured scoped policy, detailed redacted ledger findings and unified CLI/panel drift projection.
- Extend synthetic integration and installed VSIX tests; candidate qualification and publication remain pending.

## [0.1.1] — 2026-12-02

- Automatically publish accepted release versions on merge into main; retain verified tag and manual recovery paths.
- Remove unmatched screenshot packaging glob and expose the original VSCE error on failed packaging.
- Publish GitHub Releases automatically alongside Marketplace and Open VSX using the same verified artifact.
- Correct the eight screenshot filename extensions to match their actual JPEG bytes, without recompression.
- Fix broken Marketplace screenshots in English, Spanish and Portuguese using public HTTPS JPEG URLs.
- Fix public documentation links and remove UTF-8 BOM from the release acceptance JSON.
- Verify screenshot references and exact remote image bytes during release qualification.

## [0.1.0] — 2026-12-02

- Nine localized central sections, guided configuration and verified source navigation.
- Independent engine profiles, restricted synthetic rehearsals and redacted evidence.
- Exact-plan approvals, cancellation, down/forward, independent backup/restore and owned cleanup.
- Installed E2E on VS Code 1.147.0 and 1.149.0, real screenshots and OIDC release tooling.
- Preserve native prompt focus and retain review results when export selection is cancelled.

## 0.1.0-dev — development history

- Offline PostgreSQL migration, schema, ledger and evidence intelligence.
- Central Control Center and explicit synthetic qualification harnesses.
- Native file selection and manifest draft, version comparison and metadata ledger review.
- Local release-candidate packaging and inspection tooling; no published version or production qualification.
