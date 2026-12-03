# Runtime and product qualification candidate

## Per-statement PostgreSQL qualification

The fixed typed fixture now has an additional private-cluster runner that journals every mutating statement, transaction boundary, disconnect and snapshot observation individually. The fixed program includes setup, six transaction groups, one expected SQLSTATE 23502 and seven exact snapshots. A durable intent is published before each command, a result after it, exact program and statement digests are linked, and partial/unknown/failure outcomes stop further mutations. A bounded psql session keeps each group on one connection; expected SQL failure exits with ON_ERROR_STOP and is followed by verified disconnect and an independent snapshot. The additional actual disconnect test verifies rollback of uncommitted DDL. No arbitrary workspace SQL, SQL script import, source connection or product execution capability. Snapshot queries are grouped read-only probes. The original group-based tests remain intact.

The Linux PostgreSQL 16 quality job runs the candidate on a freshly created private Unix-socket cluster, not Docker. CLI `statement-review ROOT RUNID` and central panel display only redacted, local-unverified review. Exact plan version changes invalidate old review until a versioned migration is implemented; no replay, resume or cleanup authority. This candidate is not a Docker per-statement runner.

## Native inputs and review

`goose-review ROOT SELECTION` accepts a bounded explicit goose-native-selection JSON with version and paths. Exactly one Up and one Down directive at unambiguous lexical boundaries; additional directives, nontransactional scripts, unterminated statements and ambiguous sections block. Both directions have independent hashes and static metrics, never implicit down or native tool execution.

`native-state ROOT MANIFEST PROJECTION` accepts metadata-only native-state-projection: golang-migrate version/dirty (not full history), Alembic heads (not full history), TypeORM id/timestamp/name rows with unknown native checksums. Existing manifest exact file checks still apply. No Python/JavaScript execution.

`exchange-bundle ROOT MANIFEST all|consumer,consumer` builds all selected envelopes from one reviewed analysis, and `exchange-bundle-review ROOT FILE` checks consistent exact report/manifest digests, metrics and unique consumers. Producer-side contract only; no actual interoperability claim.

## Evidence retention

`archive-removal-preview ROOT SOURCE_JOURNAL_JSON` previews removal only of a reproducible redacted journal-review export derived from a completed external journal with no declared residual, interruption or pending statement. `node tools/evidence/remove-review.mjs ROOT SOURCE_JOURNAL_JSON` requires an interactive exact digest confirmation, rechecks source and export content and file identity, and removes only the redacted copy; original retained. No deletion of runtime chains, failed or interrupted reviews, SQL, external resources or automatic pruning. Trusted non-hostile local directory only. External claims are not authenticated.

## Integrated Docker qualification

`pnpm build`, then `node tools/postgres/qualify-suite.mjs ROOT DRAFT` on trusted Linux with an already present pinned PostgreSQL 16 image and sufficient split budget. Four distinct interactive exact-digest approvals, no downloads. First runs fixed runtime and typed groups with durable evidence and exact cleanup, then independent recovery in two freshly owned containers only after successful first stage. No arbitrary SQL. Any denial, unknown cleanup, stale config or failed runtime blocks continuation. The final binding can be manually saved and reviewed with `qualification-suite-review ROOT FILE`. Local review reconciles configuration, exact runtime parent, typed fixed program, cleanup, snapshots and digest chains. It never proves authenticity or enables production/release. Real Docker qualification remains NOT RUN until performed on an actual eligible host; mocks cannot qualify it.

## Release candidate and real Extension Host

`pnpm package:candidate TRUSTED_VSCE_JS EXACT_VERSION` produces a candidate and digest as previously documented. `pnpm test:installed TRUSTED_CODE_EXECUTABLE VSIX EXPECTED_SHA256` validates exact artifact bytes, installs a private copy in a fresh isolated profile/extensions directory, confirms installed version, verifies complete installed file inventory and canonical manifest (only VS Code \_\_metadata rewrite allowed), loads those installed bytes via Extension Development Host, verifies central command, singleton, close/reopen and locale changes, and rechecks installed bytes. No downloads or publication. Physical Activity Bar click, screenshots, accessibility/theme and actual normal-mode use remain separate acceptance gates. Actual VSIX packaging/install and real host run remain NOT RUN until observed.

## Scope

Five additional localized host-mediated central actions; no identity or panel model changes. Existing three quality checks retained, no publication or scheduled continuity. SQL Server/MongoDB remain post-1.0; MySQL, MariaDB and SQLite require independent engine gates. No full product readiness declaration.

See [RELEASE_DOSSIER](RELEASE_DOSSIER.md) for exact source revalidation, strict risk waivers, parent-bound statement Docker candidate, native revision projections, qualification history, fail-closed release dossier, measured offline performance/core coverage and unsigned build-to-VSIX inventory. Actual Docker and release acceptance remain independently gated.

## PostgreSQL workspace Docker candidate — 2026-12-01

Introduces interactive owned-container rehearsal for the restricted workspace DDL subset. Both provisioning and execution approvals include the exact source-bound manifest, compiled statements, fixed setup, role probe, snapshot and recovery policy. Reuses the qualified-candidate isolation/ownership/budget checks. Dedicated LOGIN role, no inherited memberships, public/temp/database CREATE denied, fixed search_path; rechecks role and source before statements. Immutable child journal bound to parent execution/target/config and offline bound review. Empty baseline and final catalog snapshot compare exact columns, types, nullability, single-column primary/unique constraints and explicit ordered indexes; evidence exports hashes only. Partial/unknown results stop; no automatic resume. Existing fixed rollback/backfill/backup/restore fixtures retained. Workspace-specific DML/backfills, down/forward recovery, independent workspace restore, live external metadata connector/SecretStorage and full UI wiring remain open. Docker/CI evidence not yet run in this session; no qualification promotion.

Local interactive command after `pnpm build`: `node tools/postgres/rehearse-workspace-docker.mjs ROOT CONFIG DRAFT`. Use a pinned local PostgreSQL 16 image and synthetic workspace only. Review with `persistivo workspace-bound-review ROOT CONFIG RUNID`. No release authority.

## PostgreSQL workspace completion candidate

The Linux operator can execute the reviewed bounded workspace subset with `node tools/postgres/rehearse-workspace-docker.mjs ROOT CONFIG DRAFT [RECOVERY_SELECTION]`; a recovery selection binds explicit down/forward SQL files in the selected root, verifies exact prior/final schema and data, and uses separate journals. The independent two-container path is `node tools/postgres/qualify-independent.mjs ROOT DRAFT CONFIG`. CREATE/DROP INDEX CONCURRENTLY run outside atomic groups; an error may leave durable earlier effects or an invalid index, and never authorizes automatic replay. Source capture is opt-in from the Control Center; separate DNS and TLS connection approvals, a metadata-only role, exact version/host/IP/CA/client and SecretStorage selection are mandatory. Interrupted cleanup is opt-in via `node tools/postgres/recover-workspace.mjs ROOT DRAFT PARENT_RUN_ID runtime|origin|destination` or Control Center; requires the creating process to have exited and an exact private host receipt in the current user's restricted ownership directory. No workspace file alone can authorize deletion. Ambiguous identity remains blocked; original journals remain immutable. Qualification remains NOT RUN until real checks are recorded.
