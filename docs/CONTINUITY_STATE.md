# Persistivo — continuidad operativa

Updated: 2026-12-01. Package 1/5: PostgreSQL Productive Runtime.

## Git state

- Repository: Drako01/persistivo.
- Last merged PR: [#27](https://github.com/Drako01/persistivo/pull/27).
- Observed main: `b2168dd8ae2fbac48bef732192cee982ffb6509e`.
- Active branch: `feat/postgresql-runtime-completion`.
- Last observed code checkpoint before this increment: `335aa231c33495629065d62ca6c73b14ca4addaa`.
- Branch created from merged PR #27; zero divergence before this increment.
- Open PR: none; #27 merged; do not open #28 until functional scope complete.
- AutoMerge: authorized only after full package implementation and opening PR. Required checks must pass. Scheduled automation disabled by owner.
- CI for branch: not run/verified by this session. Baseline PR #26 supplied by owner: [run 46755901993](https://github.com/Drako01/persistivo/actions/runs/46755901993), 665 tests, 3 platforms, core lines 98.52%, branches 91.85%, functions 99.20%. Do not extrapolate to current branch.
- Resolve current branch HEAD via Git; a document cannot contain the SHA of its own commit.

## Code inventory

Existing branch: restricted SQL compiler, source/statement bindings, workspace plan, statement runner, immutable per-statement journal, private-cluster restricted-role smoke harness. Real execution status for this branch remains unverified.
This increment: interactive Docker workspace execution candidate; exact approvals; dedicated role probe; before/after schema snapshot; explicit unique index modeling; bound journal and offline review; integration and regression tests; documentation.

## Requirements and gates

- RF/RNF: no newly closed IDs; maintain existing checklist statuses.
- Partial: PostgreSQL workspace analysis/plan/journal/recovery review; not a qualified productive runtime.
- Pending accreditation: exact approval/ownership, restricted role, before/after snapshots, cleanup and cancellation. Pending implementation: workspace DML/backfills, data invariants, transactional/down/forward recovery, independent workspace backup/restore, lock observations, external read-only metadata connector and credentials/TLS/DNS controls.
- Docker real, installed VSIX, Extension Host real: pending accreditation.
- PRODUCTION_GO=NO. Next packages blocked until PostgreSQL dependencies and gates verified.

## Validation and limitations

- GitHub refs and comparison inspected; direct git access in session failed DNS resolution for github.com.
- No local test or Docker execution performed. No new coverage claims.
- Required checks: offline-core (ubuntu-latest), offline-core (windows-latest), offline-core (macos-latest).
- Local: pnpm install --frozen-lockfile; pnpm typecheck; pnpm test; pnpm test:coverage:gate; pnpm test:benchmark. Run the existing private PostgreSQL and Docker qualification harnesses according to docs/PRODUCT_QUALIFICATION.md.
- Review docs/ROADMAP.md and docs/ACCEPTANCE_CHECKLIST.md for exact status and evidence.

## Next concrete action

Validate PR #27 with its required checks and enable AutoMerge under repository protections, then complete outstanding workspace data/recovery and external connector requirements. Docker local command: pnpm build && node tools/postgres/rehearse-workspace-docker.mjs ROOT CONFIG DRAFT. Keep source metadata-only/read-only. Do not open a documentation-only PR or begin Package 2 until Package 1 is integrated and required gates are satisfied.

Next packages in order: Multi-Engine Architecture (MySQL, MariaDB, SQLite); Complete Product Experience (nine views, actual host, EN/ES-AR/PT-BR); Ecosystem & Enterprise Integration; Production Release Candidate. SQL Server/MongoDB excluded from v1.0; publication requires express owner approval.

Additional increment: artifact allowlist for parent/child binding and redacted evidence, explicit separate USAGE/CREATE privilege probes, pre-binding source/ownership checks, final role revalidation, and bound-journal regression. Tests remain not run until CI/local evidence.

## PostgreSQL completion branch — 2026-12-01

PR #27 merged at `b2168dd8ae2fbac48bef732192cee982ffb6509e`. New branch `feat/postgresql-runtime-completion` remains unsubmitted until the entire package scope is implemented. This increment adds bounded synthetic integer/boolean/null INSERT and NULL-only backfill, deterministic state simulation, nullability/unique constraints and exact redacted row multiset verification, source-bound data hashes, runtime integration and tests. No tests executed in this session; no RF/RNF promotion. Pending transactional/down/forward recovery, independent workspace backup/restore, lock observations and live metadata-only connector with credential/TLS/DNS security. No Multi-Engine work.

Next concrete action: implement source-bound transactional and explicit recovery execution. Owner requested full package before opening or enabling AutoMerge. Automation remains disabled.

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
