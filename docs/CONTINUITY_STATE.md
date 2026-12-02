# Persistivo — continuidad operativa
Updated: 2026-12-01. Package 1/5: PostgreSQL Productive Runtime.

## Git
- Last merged PR: #27; main observed `b2168dd8ae2fbac48bef732192cee982ffb6509e`.
- Active branch: `feat/postgresql-runtime-completion`; code checkpoint before this documentation and cleanup UI increment: `0fe0824bbcb14683fead20f09212d11c81010d26`.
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
- Direct Git DNS and Docker/PostgreSQL unavailable in this session; implementation and tests committed via GitHub; no claimed new PASS/coverage. Branch-push Quality run 46774560501 identified TS7053 in panel action labels; corrected in 0fe0824. Required matrix remains unchanged; branch-specific push trigger added to qualify before PR opening.
- Required checks offline-core (ubuntu-latest), (windows-latest), (macos-latest). Validate exact HEAD with `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage:gate`, `pnpm test:benchmark`; private PostgreSQL 16 harness on Linux `node tools/postgres/test-fixed-sql.mjs`.
- Local real Docker: `pnpm build`; `node tools/postgres/rehearse-workspace-docker.mjs ROOT CONFIG DRAFT [RECOVERY_SELECTION]`; `node tools/postgres/qualify-independent.mjs ROOT DRAFT CONFIG`; interrupted cleanup `node tools/postgres/recover-workspace.mjs ROOT DRAFT PARENT_RUN_ID runtime|origin|destination`.
- Confirm actual checks and inspect any failures. No production gate or other engine may be advanced without PostgreSQL qualification.
