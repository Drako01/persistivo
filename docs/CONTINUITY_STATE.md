# Persistivo — continuidad operativa
Updated: 2026-12-02 UTC. Package 2/5: Multi-Engine Architecture (PR #29).

## Git and owner gate
- Branch: `feat/multi-engine-architecture-29`. Code checkpoint before this documentation update: `4dc1cbcf7b12fb691de8700edd59441558d73344`. Resolve current HEAD from GitHub; do not treat this checkpoint as a mutable branch reference.
- Base PR #28 merged; preserve all PostgreSQL functionality. No PR #29 opened yet. Open only when A–J implementation and required CI are complete. AutoMerge only with protected integration and owner conditions; no bypass. Do not begin packages 3–5, publish, or schedule automation.
- No claim of production readiness. `PRODUCTION_GO=NO`.

## Implemented
- Separate MySQL 8.4, MariaDB 11.4, SQLite 3.x restricted dialect inspectors and capability profiles; PostgreSQL original runtime unchanged. Common adapter registry and typed operational registry. Source span, destructive/implicit-commit risks, dependency and engine-bound policy/ledger/framework review.
- MySQL and MariaDB: real InnoDB isolated disposable two-target containers, pinned image digest and exact version check, strict SQL modes, charset/collations, restricted runtime user, identity/daemon/network/resource verification, DDL implicit commits, persistent DML groups with savepoints and verified rollback, explicit down/forward, logical backup and independent restore, per-statement durable journal.
- SQLite: canonical read-only source inspection, owned synthetic origin/destination identities, transactional DDL/DML, bounded PRAGMA, foreign keys, WAL/checkpoint and native independent backup, rollback, table rebuild primitives, exact data/schema hashes.
- Metadata-only server TLS connector: numeric IP pinned, DNS and connection approvals separate, CA/client digest, read-only transaction, restricted grants, catalog/constraints/indices/FKs and redacted normalized snapshots. SQLite source WAL/sidecars are fail-closed (owned WAL is supported).
- Per-project engine-scoped configuration, metadata schema drift, FK graph, framework SQL export/ledger, risk waivers, journals, evidence JSON/Markdown/JUnit, history, comparison and local fail-closed release gate.
- Private host ownership receipts and fresh cleanup approval; never use imported journal alone or replay uncertain SQL. Linux server and POSIX SQLite recovery; Windows immediate cleanup, interrupted cleanup blocked until host ownership can be verified.
- CLI and central panel actions in EN/es-AR/pt-BR without changing PostgreSQL actions. SecretStorage opt-in for external metadata source credentials.

## Evidence and remaining gates
- [PR #28 CI](https://github.com/Drako01/persistivo/actions/runs/46775512653), PostgreSQL prior validation retained.
- [Quality 46792168721](https://github.com/Drako01/persistivo/actions/runs/46792168721), code `725390b373c5f6533a33e671b927e053a3d1d2c5`: SUCCESS all three required jobs, real MySQL 8.4.4, MariaDB 11.4.5 and SQLite via Node 22.16.0 plus PostgreSQL 16.
- [Quality 46792514918](https://github.com/Drako01/persistivo/actions/runs/46792514918): new WAL test exposed residual files after restore; no PASS falsely recorded. Correction `271bd33cfbc776a503aae375c61d7508d4dc267d` uses native mode transition/checkpoint on verified owned databases, not blind sidecar deletion.
- [Quality 46792801165](https://github.com/Drako01/persistivo/actions/runs/46792801165) and [Quality 46792937319](https://github.com/Drako01/persistivo/actions/runs/46792937319): final expanded validation not completed at this checkpoint. Inspect exact current SHA and all three outcomes.
- New real TLS fixture runs host native client against loopback-only owned server with generated CA and IP certificate; tests positive metadata capture and excessive privilege/approval/digest rejection. Do not claim PASS before actual CI evidence.
- New tests exercise abrupt SQLite child termination/private receipt/foreign-file protection, WAL checkpoint/restore and real MySQL/MariaDB DML rollback vs partial DDL. Fix any failures and confirm actual engine integrations.
- See [MULTI_ENGINE_QUALIFICATION](MULTI_ENGINE_QUALIFICATION.md) for capability/test matrix. Remaining functional verification includes complete integration, negative cases, concurrency/cancellation and evidence manipulation on exact HEAD; no premature A–J closure.
- Owner-only local validation (separate from implementation): actual user-host Docker, real Extension Host interaction and installed VSIX. No local results fabricated.

## Exact next action
Inspect newest branch Quality run (Linux logs include PostgreSQL, MySQL, MariaDB and TLS harnesses). Fix failed tests without lowering gates; add missing runtime/concurrency/security cases and validate final diff. Update matrix with exact SHA and links. Only open PR #29 when every package is complete and required checks pass.
