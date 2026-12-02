# Persistivo — continuidad operativa
Updated: 2026-12-01. Package 1/5: PostgreSQL Productive Runtime.

## Git
- Last merged PR: #27; main observed `b2168dd8ae2fbac48bef732192cee982ffb6509e`.
- Active branch: `feat/postgresql-runtime-completion`; verified code checkpoint: `d2456874c45ca0f6c6888e08b7351b4ade040029`.
- Owner gate: package implementation must be complete before opening #28; no AutoMerge before qualification checks. No publication or Multi-Engine work. Scheduled automation disabled.
- Resolve branch HEAD and PR state directly from GitHub on continuation.

## Functional inventory
- Restricted PostgreSQL 16 workspace compiler, typed synthetic integer/boolean/null DML, PK/unique, bounded backfills and exact row multiset + catalog verification. No general-purpose SQL execution.
- Immutable approval-bound source/target/config journal; grouped transactions and standalone CREATE/DROP INDEX CONCURRENTLY; stop on failure, identify committed boundaries and ambiguous effects. No automatic replay.
- Authored down/forward stages compare exact schema and rows to the prior/final states. Separate child journals.
- Two-owned-container logical backup/restore, exact digest and snapshot comparison, restricted roles and ownership verification.
- Cancellation during psql execution, bounded timings/lock sampling, automatic exact target cleanup; explicit interrupted cleanup requires a private host receipt, dead creating process, matching journal, original config, exact daemon/container/owner verification and a fresh approval. If identity is ambiguous, block; no volume removal.
- Live metadata-only PostgreSQL TLS connector: separate DNS/connection approvals, pinned IP and CA/client digests, role permissions and read-only transaction, opt-in SecretStorage and redacted output.
- Control Center actions and CLI operator harnesses for the above. Private-cluster smoke fixtures for actual down/forward, concurrent partial DDL, independent backup/restore and TLS denial scenarios.

## Boundaries
- Workspace runtime supports only the explicitly compiled subset. Arbitrary SQL, external writes, implicit production connections, arbitrary backup imports and automatic resume blocked.
- Docker workspace runtime and interrupted cleanup: trusted local Linux daemon; other platforms blocked rather than simulated.
- Receipts outside workspace in private user ownership store; creating process must be gone for interrupted cleanup. Crash before identity persisted remains manual and unverified.
- No RF/RNF closure claimed. PRODUCTION_GO=NO until actual evidence; qualification of Windows/macOS/Linux offline, real Docker, Extension Host and installed VSIX remains required.

## Validation and next action
- Direct Git DNS and Docker/PostgreSQL unavailable in this session; implementation and tests committed via GitHub. Branch-push CI initially found TS7053 in panel labels and cross-family BlockList address rejection; both corrected. See verified evidence below. Required matrix unchanged.
- Required checks offline-core (ubuntu-latest), (windows-latest), (macos-latest). Validate exact HEAD with `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage:gate`, `pnpm test:benchmark`; private PostgreSQL 16 harness on Linux `node tools/postgres/test-fixed-sql.mjs`.
- Local real Docker: `pnpm build`; `node tools/postgres/rehearse-workspace-docker.mjs ROOT CONFIG DRAFT [RECOVERY_SELECTION]`; `node tools/postgres/qualify-independent.mjs ROOT DRAFT CONFIG`; interrupted cleanup `node tools/postgres/recover-workspace.mjs ROOT DRAFT PARENT_RUN_ID runtime|origin|destination`.
- Open the complete implementation PR; require green checks on its exact merge candidate, preserve local qualification gates, and do not begin another engine or publish.

### PostgreSQL completion — verified branch CI, 2026-12-02 UTC (2026-12-01 Argentina)

- Exact tested code SHA: `d2456874c45ca0f6c6888e08b7351b4ade040029`; [Quality run 46775161678](https://github.com/Drako01/persistivo/actions/runs/46775161678), Node 22.16.0, frozen pnpm install and typecheck PASS on Ubuntu, Windows and macOS.
- Tests: Ubuntu 747 PASS / 0 FAIL; Windows and macOS 746 PASS / 0 FAIL / 1 Linux-only ownership receipt test skipped per platform. Core coverage: lines 98.53%, branches 91.56%, functions 98.39%.
- Real private PostgreSQL 16.16 on Ubuntu: rollback on disconnect, per-statement journal, down/forward exact catalog and data, partial concurrent index failure, restricted role, independent cluster restore and actual loopback TLS metadata-only/denial tests PASS.
- This qualifies the tested code and private-cluster integration, not Docker isolation/provisioning end-to-end, real Extension Host / installed VSIX, or production release. Those remain NOT RUN; PRODUCTION_GO=NO. RF/RNF statuses are not promoted without their complete evidence.
- Branch-specific Quality push trigger allows pre-PR testing; original required check names and protections unchanged. No next engine until owner-approved qualification boundary.
