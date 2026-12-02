# Multi-engine qualification — package 2/5 (PR #29)

This matrix is a capability and evidence register, **not** a blanket PASS or production certification. PostgreSQL remains on its existing dedicated adapter. MySQL and MariaDB have separate version/profile/metadata/SQL strategies with shared transport and bounded InnoDB implementation. SQLite uses native file/database APIs.

| Capability | PostgreSQL 16 | MySQL 8.4 | MariaDB 11.4 | SQLite 3.45–3.59 candidate | Implementation and tests |
| --- | --- | --- | --- | --- | --- |
| Exact engine/version | 16.16 verified | 8.4.4 verified | 11.4.5 verified | 3.49.1 on Node 22.16 | core/engine-registry, server-runtime-policy, sqlite-runtime; registry/operational contracts |
| Dialect parser / source locations | existing grammar | separate policy | separate policy (sequences, RETURNING, system-versioning recognized conservatively) | distinct brackets, PRAGMA/ATTACH restrictions | core/relational-lexical, relational-risk; dialect and analysis tests |
| Metadata-only | existing TLS client | real client, pinned IP/CA | engine-specific TLS client | verified read-only local file | adapters/postgres-source, server-source, sqlite-catalog; real TLS harness pending exact HEAD |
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
| Real integration | 16.16 prior | positive real CI | positive real CI | real native SQLite tests | Quality 46792168721; expanded negative/TLS/WAL gates require final CI |

## Version and execution limits
Version candidates are not blanket qualified versions. Exact runtime version must equal requested version. MySQL and MariaDB require Linux trusted local Docker and exact locally installed official image digest; their typed compiler targets InnoDB, not arbitrary storage engines. SQLite accepts only trusted local roots and the native runtime's exact SQLite version. Other engines (including SQL Server and MongoDB), arbitrary SQL execution, unverified storage engines or unsupported syntax remain blocked. SQLite source WAL/hot journals are rejected rather than silently reading an inconsistent snapshot. On Windows, private ownership permission proof for interrupted cleanup is unavailable; normal immediate cleanup remains available. Sidecars or unrecognized identities never become deletion authority. No broad parser, unsupported online DDL, arbitrary expression, trigger, stored procedure, extension or user data write claim.

## Verification
- Exact positive checkpoint: 725390b373c5f6533a33e671b927e053a3d1d2c5, [Quality 46792168721](https://github.com/Drako01/persistivo/actions/runs/46792168721).
- Required matrix unchanged: offline-core Ubuntu, Windows, macOS. Frozen install, typecheck, build, tests, coverage gate, benchmark, existing PostgreSQL real harness, real MySQL/MariaDB rehearsal and native-client TLS fixture.
- Expanded negative/rollback/WAL/TLS/ownership/evidence tests: inspect current branch run. An unexecuted or failed gate is NOT RUN or FAIL, not PASS.
- Owner-specific Docker host, Extension Host and installed VSIX remain NOT RUN by this session.
- See [CONTINUITY_STATE](CONTINUITY_STATE.md) for latest exact code checkpoint and unresolved gates. No A–J completion claim until final evidence is recorded.
