# RFC M9 — SQL Server adapter

Status: implemented candidate subset; exact qualification NOT_RUN. RF-45.1–45.4. No production authority.

## Profile and isolation

SQL Server 2022 Developer, explicit exact 16.0 build and official MCR image digest, Linux amd64 local Docker only. The operator explicitly accepts the Developer nonproduction license. No implicit pull, host mounts, published ports, shared network, privileged mode or persistent volumes. Fixed CPU/memory/tmpfs budgets, exact target/nonce/daemon identity before every operation, two separate approvals and private receipts. Credentials travel through stdin, never argv, journal or UI.

## Source

Metadata-only approved TLS via exact trusted sqlcmd client and certificate digest, fixed database/schema/role and pinned IP; least privilege verified. No business rows, arbitrary SQL or mutation. Catalog projections hash table/column/constraint/index/FK identities and definitions; absent metadata under partial coverage remains unknown. Loopback self-signed TLS exception is confined to the owned synthetic target.

Source capture requires strict TDS 8.0 (`sqlcmd -N s` with the server certificate pinned by `-J`). It accepts SQL Server 2022 (16.0) and 2025 (17.0) exact builds.

- SQL Server 2022 for Linux rejects every strict connection with error 17821, so on Linux it can be captured only from 2025. The owned TLS source fixture qualifies against SQL Server 2025.
- Owned synthetic rehearsal, journal, restore, cancellation and recovery stay qualified on 2022 only. They report `OWNED_REHEARSAL_VERSION_UNQUALIFIED` for 2025.
- The least-privilege guard accepts `VIEW SECURITY DEFINITION` and `VIEW PERFORMANCE DEFINITION`, which SQL Server 2022+ derives from `VIEW DEFINITION`. Any data-reading permission still fails closed.

## Static semantics

T-SQL GO batch boundaries, quoted identifiers, nested comments, restricted type/column projection, constraint/index lexical risk, exact qualified dependencies, explicit unnamed transaction grouping. No stored procedure, dynamic SQL, SQLCMD include, bulk I/O or unverified execution. Native framework ledger exports for seven frameworks reuse existing contracts. Imported native checksums are not raw source-byte checksums. Unrecognized grammar remains unknown, not safe.

## Owned runtime and evidence

Fixed deterministic synthetic plan, exact ID/value/count/sum invariants, typed currency transition, nullable/index checks, transaction rollback and savepoint probes, explicit down and forward, native BACKUP/RESTORE to a distinct approved disposable target. The same-total negative variant proves that aggregate equality alone cannot establish integrity. Unknown transport outcomes are never retried. Journal intent/result and exact cleanup; interrupted cleanup remains Linux-only and requires new approval.

## Qualification

Run the exact candidate's Windows/WSL and installed VSIX matrix, independent real SQL Server fixture and TLS metadata runner, plus four-engine regressions. No PASS before observed results. No claim of broad T-SQL grammar support, production backup restoration, Windows Docker or remote runtime.


### Static index and constraint projection

Typed projections include index key order, clustering, included columns, online declaration, composite foreign keys, referential actions, and source spans. They are evidence of declared syntax, not proof of locking behavior or execution. Native catalog captures can be directly compared. Terminal journal reason codes and cleanup bindings remain fail-closed.

Independent restore validates captured archive bytes and origin plan/source binding before any destination provisioning. Invalid or duplicate transfer allocations are wiped, including backup observation journal failures. Imported journal enums are exact strings; cancellation is checked during history scanning and journal review.

### RF-45.2 / RF-47–49 candidate integration

SQL Server dependency review retains ambiguous definitions instead of resurrecting their identity after a third CREATE, exposes unique forward candidates as unresolved, and projects dependency diagnostics in Control Center. Enterprise timelines expose version changes and reject ambiguous timestamps; strict coverage gates block uncomparable transitions. JSON, Markdown, JUnit and Control Center carry the result. Regression tests written, exact-head NOT_RUN; CODE_COMPLETE=NO. No PR or release.

### RF-41/43/45.2 — SQL Server phase workbench

The existing phase selection, preview, create-only publication, discovery and Control Center contracts now accept SQL Server 2022 explicit SQL exports. Seven framework selection contracts share the restricted T-SQL inspector, statement spans, transaction groups, redacted forward/rollback dependencies and unknown coverage. Native discovery covers Flyway, Prisma, go-migrate and the supported two-directive Goose subset; Goose rejects GO inside combined phases. Prisma's provider lock binds SQL Server explicitly. The discovery confirmation reuses its original workspace identity and rechecks inventory before publication. No new runtime execution authority. Tests written; exact-head qualification NOT_RUN; CODE_COMPLETE=NO.

### Integrated candidate evidence — 2026-12-05

The native catalog projects disabled/untrusted check and foreign-key constraints and disabled indexes without object names. Unresolved references propagate potential impact; complete coverage is evaluated on the side where an object is absent. Full source envelopes bind version, TLS policy, scope and non-authorizing status. Native crash-recovery qualification deliberately terminates only the authorized synthetic child after an observed up statement, then invokes exact-owned recovery with fresh approval. The original incomplete journal remains incomplete, and the cleanup observation is independently bound. Native tests NOT_RUN.


### RF-45.2 — typed T-SQL data observation

Added bounded redacted projections for explicitly schema-qualified literal INSERT VALUES (including multiple rows), UPDATE assignments, DELETE and single-table SELECT, with cardinalities, scalar categories and restricted equality/IS NULL predicates. Complex expressions, joins, SELECT INTO, unknown schema, variables and ambiguous statements remain lexical/unknown; no imported SQL execution. Qualified SELECT dependencies now participate in impact and framework review. CLI and Control Center expose the typed observations; regressions include unsupported grammar, redaction, dependency and locale cases. Exact-head validation NOT_RUN; CODE_COMPLETE=NO. No change to runtime or release authority.


### RF-45.2 / RF-46.2 — redacted index and dependency evolution

Mongo catalog comparisons expose individual index changes; missing collections remain unknown at index level, and absence under partial inventory is not deletion. Document comparisons retain both previous and current dependency observations, including unknown disappearance and changed declared-field status. SQL Server risk changes respect missing-side coverage and propagate possible dependency impact even when only risk metadata changed. CLI and localized Control Center share the same results; stale Prisma and approval errors have localized closed diagnostics. Tests written; owner execution pending. No execution or publication authority.


### RF-45.2 — bounded static savepoint review

The SQL Server batch and framework reviewers distinguish explicit savepoints and partial rollback from full rollback, with case-sensitive digest identities, scope isolation, conservative handling of duplicate/unknown names and rollback-invalidated later savepoints. UI exposes bounded redacted observations in all existing locales. This is static review only; no runtime authority. Regression written; owner execution NOT_RUN. No release or PR.

Typed T-SQL review rejects unquoted syntax words as identifiers, case-ambiguous duplicate columns, contradictory nullable primary keys and multiple primary declarations. Restricted equality does not infer SQL NULL comparison semantics. Quoted bracket identifiers remain distinct from keyword syntax. All changes remain static observations.

### RF-41.3/41.4 / RF-45.2 — exact phase coordinates and multi-target dependency review

Goose native sections now retain the parser's exact offsets, reused by both discovery and explicit phase review (including CRLF and indented directives). T-SQL dependency review observes every bounded DROP TABLE target, including the exact IF EXISTS form, rejects ambiguous lists without partially invalidating known definitions, and enforces the source limit before constructing line offsets. Tests written, owner execution NOT_RUN; no new execution authority or acceptance. Baseline 055f87410f5c2b347272748ba93b0c17ba76f0fb.

### RF-45.2 / RF-45.4 — SQL Server native component-level catalog drift

Native metadata captures now preserve separate redacted digests for tables, columns, composite indexes, checks and foreign keys. Component identity is scoped to its owning table; member ordering is canonical without losing ordinal metadata. CLI and the localized Control Center expose individual changes and preserve transitive impact. Legacy digest-only snapshots remain readable; missing components under partial coverage or a legacy snapshot are UNKNOWN. Duplicate components and missing names in native captures fail closed. No execution or publication authority. Regression tests written; integral local validation pending. Baseline 13dbbb9f9134475d1a28e92f303bbf10e763d6f4.

### RF-41.1/41.4 / RF-45.2 — SQL Server native Liquibase changelog parity

The existing restricted local XML/YAML/JSON SQL-file changelog parser now accepts exact SQL Server versions. SQL Server exports use the existing schema-2 phase contract, not an incompatible legacy relational manifest. CLI preview identifies the create-only destination; the Control Center offers SQL Server in the same localized onboarding flow and navigates to the bound phase review. Missing rollback remains UNKNOWN; MongoDB, remote includes, entities and arbitrary native programs remain rejected. Existing four-engine manifest behavior is preserved. Added three-format, exact-byte approval, duplicate publication, source mutation, redaction and UI regressions; NOT_RUN. Baseline 715cb36721e364c972f7b9baad3332f2ece393fe. No PR/release or completion claim.

### RF-45.2 / RNF-04 — broader fixed SQL Server catalog metadata

The catalog-only source program now includes type schema, identity seed/increment (not current value), computed column definition/persistence, generated/hidden columns, temporal history identity, index options and replication flags. Left joins retain index headers where no ordinary column is exposed. All raw metadata stays inside the redacted normalization boundary. Component grouping uses indexed table lookup and set membership instead of repeated global scans. Regression written; native server verification and full validation NOT_RUN. Baseline be607293ea5131502251bc8e287ff3784d70b397. No execution or release authority.
