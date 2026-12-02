# Multi-engine qualification — package 2/5 (PR #29)

This matrix is a capability and evidence register, **not** a blanket PASS or production certification. The common operational registry dispatches all four engines while preserving PostgreSQL's existing native contracts. MySQL and MariaDB have separate version/profile/metadata/SQL strategies with shared transport and bounded InnoDB implementation. SQLite uses native file/database APIs.

| Capability | PostgreSQL 16 | MySQL 8.4 | MariaDB 11.4 | SQLite 3.45–3.59 candidate | Implementation and tests |
| --- | --- | --- | --- | --- | --- |
| Exact engine/version | 16.16 verified | 8.4.4 verified | 11.4.5 verified | 3.49.1 on Node 22.16 | core/engine-registry, server-runtime-policy, sqlite-runtime; registry/operational contracts |
| Dialect parser / source locations | existing grammar | separate policy | separate policy (sequences, RETURNING, system-versioning recognized conservatively) | distinct brackets, PRAGMA/ATTACH restrictions | core/relational-lexical, relational-risk; dialect and analysis tests |
| Metadata-only | existing TLS client | real client, pinned IP/CA | engine-specific TLS client | verified read-only local file | adapters/postgres-source, server-source, sqlite-catalog; real native TLS harness PASS (46794700686) |
| Catalog / schema drift | existing | information_schema + explicit omissions | MariaDB-specific index metadata | native PRAGMA | relational-catalog-service, server-catalog, sqlite-catalog, core/relational-catalog; catalog tests |
| Migration ledger / ordering | existing | declared engine-bound SQL/framework manifest | same contract, separate identity | same contract, separate identity | engine-analysis, relational-ledger, engine-framework, engine-project; no mutation of source |
| Dependencies / cycles / risks | existing | lexical refs + FK graph | lexical refs + FK graph | lexical refs + FK graph | core/relational-risk, relational-catalog; unknown remains unknown |
| Runtime targets | owned PostgreSQL | owned isolated containers | owned isolated containers | private owned origin and restore file | server-runtime-policy, server-runtime, sqlite-runtime; real harness |
| Transactions | transactional + explicit nontransactional | InnoDB DML groups/savepoints | InnoDB DML groups/savepoints | transactional DDL and DML | fixed-server-session, typed relational compiler; real integration and negative tests |
| Nontransactional DDL | concurrent index separate | implicit commit | implicit commit | not applicable | no fake rollback; partial effects recorded |
| PK/FK, unique/index, null/defaults | existing typed subset | typed subset | typed subset | typed subset, native ALTER restrictions | core/relational-plan; runtime snapshots and checks |
| Backfill / invariants | existing | count/null/unique/FK/range/sum | same | same | typed DSL, deterministic fixtures, actual measurements |
| Rollback / down / forward | existing | group rollback, explicit down/forward | same | transactional rollback, explicit down/forward | real integration, partial-DDL failure tests |
| Backup / restore | independent cluster/target | logical dump to second owned container | native mariadb-dump to second owned container | native backup to second owned file | real tests verify schema + data |
| WAL / checkpoints | n/a | n/a | n/a | owned WAL + truncate checkpoint, safe native mode transition | sqlite-runtime, WAL real test; live source sidecars blocked |
| Cancellation / cleanup | existing | signal/timeout, exact identity | signal/timeout, exact identity | between bounded synchronous native statements; exact file cleanup | docker-local, fixed-server-session, sqlite-runtime, relational-ownership; no automatic replay |
| Interrupted recovery | host receipt | Linux host receipt | Linux host receipt | Linux/macOS host receipt; Windows blocked | private identity + chain + dead PID + approval; actual abrupt-exit test |
| Security | existing | no network in rehearsal, restricted SQL and role | same, own policy | no ATTACH/extension, trusted_schema off | TLS source distinct from isolated runtime; no production DML |
| CLI / Control Center | existing commands | engine-scoped actions | engine-scoped actions | engine-scoped actions | packages/cli, packages/extension, packages/ui; EN/es-AR/pt-BR |
| Evidence / comparison | existing | redacted versioned journal + report | same | same | relational-journal/evidence; local unverified release always INCONCLUSIVE |
| Real integration | 16.16 prior | positive real CI | positive real CI | real native SQLite tests | Quality 46794700686; negative/TLS/WAL, cancellation and recovery verified |

## Version and execution limits
Version candidates are not blanket qualified versions. Exact runtime version must equal requested version. MySQL and MariaDB require Linux trusted local Docker and exact locally installed official image digest; their typed compiler targets InnoDB, not arbitrary storage engines. SQLite accepts only trusted local roots and the native runtime's exact SQLite version. Other engines (including SQL Server and MongoDB), arbitrary SQL execution, unverified storage engines or unsupported syntax remain blocked. SQLite source WAL/hot journals are rejected rather than silently reading an inconsistent snapshot. On Windows, private ownership permission proof for interrupted cleanup is unavailable; normal immediate cleanup remains available. Sidecars or unrecognized identities never become deletion authority. No broad parser, unsupported online DDL, arbitrary expression, trigger, stored procedure, extension or user data write claim.

## Package A–J traceability

| Package | Implementation and evidence |
| --- | --- |
| A | engine-registry, engine-operational-adapter, relational-operational-adapter; exact version/capability and engine isolation contract tests |
| B | relational-lexical, relational-risk, relational-plan; dialect-specific tokenization, dependency, policy and unsafe-SQL tests |
| C | server-runtime-policy, server-runtime, fixed-server-session; real MySQL 8.4.4 rehearsal, DDL partial effects, transactions, restore, TLS |
| D | MariaDB-specific profile, dialect, catalog and native client/dump; real MariaDB 11.4.5 independent rehearsal and negative tests |
| E | sqlite-runtime, sqlite-catalog, relational-ownership; real native WAL, rebuild, restore, locking, rollback, abrupt exit and cleanup tests |
| F | relational-catalog-service, relational-catalog, server-catalog, engine-framework, relational-ledger, engine-analysis; redacted field-level drift and dependency tests, real TLS capture |
| G | docker-local, relational-ownership, fixed-server-session, server-source; identity, restricted grants, pinned source, approvals, cancellation, lost connection, cleanup, journal tampering |
| H | relational-plan, relational-runtime evidence, relational-journal, relational-evidence; native measured invariants, rollback and independent backup hashes, structured comparison and release gate |
| I | CLI and Control Center engine-specific actions; relational-failure safe codes and EN/es-AR/pt-BR messages; preserve PostgreSQL actions |
| J | quality.yml required matrix, existing PostgreSQL harness, tools/relational/test-server-real.mjs and test-server-source-real.mjs, real native SQLite tests; final code gate below |

## Verification
- [Quality 46794700686](https://github.com/Drako01/persistivo/actions/runs/46794700686), exact code SHA `16403671f69c4f9c096d01e8e9c94f8045b27d75`: SUCCESS on Ubuntu, macOS, Windows. Ubuntu 776 passed, 0 failed, 0 skipped; Core lines 97.65%, branches 90.03%, functions 97.39%. Frozen install, typecheck, build, tests, coverage gate, benchmark and real PostgreSQL/MySQL/MariaDB harnesses passed. Native SQLite tests ran in the matrix. Real MySQL 8.4.4 and MariaDB 11.4.5 TLS metadata-only tests passed with pinned IP/CA/client, least privilege and denial checks. [Quality 46794300093](https://github.com/Drako01/persistivo/actions/runs/46794300093) also succeeded with real server disconnection, no replay and owned cleanup.
- Code checkpoint `6ce9c220d3c9b9cab593516fbe8412a62f981aed`: [Quality 46795096928](https://github.com/Drako01/persistivo/actions/runs/46795096928). This is the final expanded code qualification (including native lock contention and localized failure taxonomy). Consult the actual run conclusion; do not infer PASS from its existence. The documentation-only successor must also satisfy the required matrix before integration.
- Required checks remain offline-core Ubuntu/macOS/Windows; no test or coverage threshold reduction. Native SQLite uses bounded synchronous operations; host-level CPU/RAM/cgroup enforcement is not advertised. Unknown or unverified capabilities never become PASS.
- Owner-only gates remain NOT RUN: actual owner-host Docker configuration, actual VS Code Extension Host interaction and installed VSIX. No production readiness or release certification follows from CI; PRODUCTION_GO=NO.
