# Estrategia de verificación

Plan, no resultados ejecutados. Separar unit, integración, E2E, manual y release. No declarar PASS sin evidencia.

| Nivel          | Objetivo                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------- |
| Unit           | Modelos puros, parsing, clasificación, ordering, drift, graph, policy, invariantes, veredictos |
| Property-based | SQL bounded inputs, quoting, IDs, semántica null, compare y redaction                          |
| Integration    | Catálogo fixture, drivers, sandbox, Docker inspect, SQLite filesystem, journal, cancellation   |
| Contract       | Versioned schemas, dialect capabilities, reports, plan hash, adapter contracts                 |
| E2E            | Extension Host real, Activity Bar, panel central, analyze→plan→rehearse→report→cleanup         |
| Release        | VSIX install, CLI parity, real engine matrix, platform and accessibility gates                 |

## Fixture suite

Synthetic commerce: tenants A/B, customers, orders, payments, FK, unique, nullable columns, decimal values, boundary types, deterministic seed and clock. Good: additive change, backfill, validated constraint, safe index, authored rollback. Regressed: DROP column, type narrowing, duplicate key, orphan, incomplete backfill, changed total, failed DDL mid-batch, partial commit, restore mismatch. Preserve expected baselines and negative fixtures. No network access to customer databases.

## Safety regression suite

- Source connector cannot receive migration SQL; target swap, wrong nonce/ID, stale plan, changed SQL hashes, changed engine and unauthorized scope blocked.
- Docker context remote, privileged container, host mount/socket/network, unverified egress, resource budget unsupported blocked.
- SQL dialect-specific external access/privilege statements, malformed parser input, comments/quotes/dollar quotes, unknown syntax blocked for execution.
- SQLite attach external file, symlink parents, TOCTOU, external path, WAL behavior.
- DNS/IP, TLS, redirect and proxy tests for source metadata; secret canary in SQL literals, defaults, catalog, errors, reports and UI.
- Timeout, disk full, crash, cancel mid-DDL, implicit commit, corrupted journal, orphan cleanup and name collisions; never remove unrelated resources.
- Report truncation/corruption, source snapshot partial, changed fixture, noncomparable results, unsupported dialect, skip not pass.
- Webview CSP, injection, forged messages, stale project/run IDs; malicious import and subprocess args.

## Platform and engine matrix

Windows/Linux/macOS build/lint/types/unit. PostgreSQL real sandbox integration at M3; MySQL/MariaDB/SQLite separately qualified M6, fixed version and image digest; cannot claim support from mocks. Real Extension Host Linux PR and full release matrix. WSL/SSH/Dev Containers explicitly pending until tested. Manual keyboard, screen reader, themes, 200% zoom, i18n. Compare against Vivativo screenshots. Test fixture server/container only owned resources; cleanup on success/fail with ownership proof.

## Quality gates

Core branch coverage >=80% target, critical safety tests all executed; no unresolved required FAIL. Benchmarks: defined fixture, hardware, version, duration and memory, repeatable results; RNF targets are not measurements. Local verify script must run format/lint/types/tests/build; CI verifies exact commit and required artifacts. E2E costs optimized via cache and bounded jobs, not bypass. Record SHA, command, environment and results in checklist.

The Linux CI fixed SQL semantics smoke creates two private PostgreSQL 16 clusters using PostgreSQL 16 packages explicitly installed on the pinned Ubuntu 24.04 runner and tests backup/restore. No existing cluster, Docker isolation or product runtime qualification implied. Missing binaries fail the smoke, not silently skip.

The fixed SQL smoke also exercises six transaction groups with real expected not-null violation, explicit rollback, schema/data snapshots, compensating cleanup and competing connection lock timeout. No user JSON is executed.

The Linux fixed SQL smoke writes and rereads typed checkpoint chains and exercises an actual restricted metadata-only role against its own fresh cluster. It verifies catalog import, denial of business rows and writes, rejected system scope and unchanged fixture. Never execute negative probes on a real source.

Seven framework golden SQL-export fixtures, dependency cycles, ledger native-checksum uncertainty, unsafe paths, tampered sources, strict ecosystem envelope and grouped UI action coverage are included. The fixtures are not actual native framework executions.

See [PRODUCT_QUALIFICATION](PRODUCT_QUALIFICATION.md) for the per-statement private-cluster candidate, native review, redacted evidence removal, combined interactive Docker qualification and exact installed VSIX/Extension Host checks. Candidate execution remains subject to the documented gates; no publication or production authority.

See [RELEASE_DOSSIER](RELEASE_DOSSIER.md) for exact source revalidation, strict risk waivers, parent-bound statement Docker candidate, native revision projections, qualification history, fail-closed release dossier, measured offline performance/core coverage and unsigned build-to-VSIX inventory. Actual Docker and release acceptance remain independently gated.
