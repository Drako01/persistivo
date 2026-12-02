# Persistivo — continuidad operativa
Updated: 2026-12-02 UTC. Package 3/5 — Complete Product Experience.

Active branch: `feat/complete-product-experience-30`. Previous PR #29 merged. Code checkpoint: `1b4da59e61b832c23be657fd20b6dcce0deb0c7c`. Resolve latest ref and required checks, preserve all accumulated changes. No draft/partial PR, no publication.

## Complete Product Experience — consolidated implementation checkpoint

Code checkpoint: `1b4da59e61b832c23be657fd20b6dcce0deb0c7c`. Branch `feat/complete-product-experience-30`. The owner requested consolidated validation after implementation rather than per-increment validation.

- Project-bound nine-section result navigation, search, keyboard focus restoration, editor-edit invalidation, explicit environment and next-action labels; no sidebar dashboard.
- Four-engine onboarding, exact config binding and conflict detection; reviewed create-only configuration, configured-project command, project picker, language preference, offline SecretStorage management and hash-bound archive removal.
- PostgreSQL catalog and drift components, imported/live read-only catalog projection; relational and framework dependency graphs with accessible table alternative; static risk totals and exact SQL source navigation, including framework exports; migration baseline differences and ledger review.
- Runtime phase and checkpoint progress, cancellation exclusion and residual notice; plans, synthetic integrity checks, recovery snapshots, journal/history drilldown, comparison and native evidence formats. All display-summary exports remain release INCONCLUSIVE and non-executable.
- Tests for domain projection, project configuration, native source capabilities, history, credential scope, host flows, client syntax and view isolation. Real host and installed harnesses now create an isolated SQLite fixture and invoke actual offline analysis through the public command. Workspace trust is disabled only in the temporary smoke-test instance; production Workspace Trust checks remain unchanged.

Validation commands: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage:gate`, `pnpm test:benchmark`; required Quality matrix and existing engine harnesses. Previous complete baseline [Quality 46891382913](https://github.com/Drako01/persistivo/actions/runs/46891382913) at `0fbd88910b9806f6314b8b8a424296915a8f745c` passed all three platforms. Subsequent candidate typecheck failure was a widened history discriminator; fixed at `c88e72cf125b90e5a76f4047bf03817b7012d7ea`. Final code run [Quality 46898516020](https://github.com/Drako01/persistivo/actions/runs/46898516020) was in progress at checkpoint; not claimed PASS. Documentation successor must pass required CI as well. Owner-local real Extension Host/installed VSIX, Docker and visual/accessibility acceptance remain NOT RUN. Do not certify 100% functional acceptance or production readiness without evidence. PRODUCTION_GO=NO. No package #31 or scheduled automation.

## Next action
Consolidate the final Quality results, fix any actual failures, complete the functional acceptance matrix and document any genuinely missing implementation separately from owner-local verification. Open the package PR only under the owner's full-scope delivery rule. No next package.

<details><summary>Previous package checkpoint (historical)</summary>

# Persistivo — continuidad operativa
Updated: 2026-12-02 UTC. Package 2/5: Multi-Engine Architecture (PR #29).

## Git and owner gate
- Branch: `feat/multi-engine-architecture-29`. Code checkpoint before this documentation update: `6ce9c220d3c9b9cab593516fbe8412a62f981aed`. Resolve current HEAD from GitHub; do not treat this checkpoint as a mutable branch reference.
- Base PR #28 merged; preserve all PostgreSQL functionality. No PR #29 opened yet. Open only when A–J implementation and required CI are complete. AutoMerge only with protected integration and owner conditions; no bypass. Do not begin packages 3–5, publish, or schedule automation.
- No claim of production readiness. `PRODUCTION_GO=NO`.

## Implemented
- Separate MySQL 8.4, MariaDB 11.4, SQLite 3.x restricted dialect inspectors and capability profiles; PostgreSQL original runtime unchanged. Common four-engine operational registry preserving the native PostgreSQL contracts, exact engine binding and typed operational registry. Source span, destructive/implicit-commit risks, dependency and engine-bound policy/ledger/framework review.
- MySQL and MariaDB: real InnoDB isolated disposable two-target containers, pinned image digest and exact version check, strict SQL modes, charset/collations, restricted runtime user, identity/daemon/network/resource verification, DDL implicit commits, persistent DML groups with savepoints and verified rollback, explicit down/forward, logical backup and independent restore, per-statement durable journal.
- SQLite: canonical read-only source inspection, owned synthetic origin/destination identities, transactional DDL/DML, bounded PRAGMA, foreign keys, WAL/checkpoint and native independent backup, rollback, table rebuild primitives, exact data/schema hashes.
- Metadata-only server TLS connector: numeric IP pinned, DNS and connection approvals separate, CA/client digest, read-only transaction, restricted grants, catalog/constraints/indices/FKs and redacted normalized snapshots. SQLite source WAL/sidecars are fail-closed (owned WAL is supported).
- Per-project engine-scoped configuration, metadata schema drift, FK graph, framework SQL export/ledger, risk waivers, journals, evidence JSON/Markdown/JUnit, history, comparison and local fail-closed release gate.
- Private host ownership receipts and fresh cleanup approval; never use imported journal alone or replay uncertain SQL. Linux server and POSIX SQLite recovery; Windows immediate cleanup, interrupted cleanup blocked until host ownership can be verified.
- CLI and central panel actions with safe actionable errors in EN/es-AR/pt-BR without changing PostgreSQL actions. SecretStorage opt-in for external metadata source credentials.

## Evidence and remaining gates
- [Quality 46794700686](https://github.com/Drako01/persistivo/actions/runs/46794700686), exact code SHA `16403671f69c4f9c096d01e8e9c94f8045b27d75`: SUCCESS on Ubuntu, macOS, Windows. Ubuntu 776 passed, 0 failed, 0 skipped; Core lines 97.65%, branches 90.03%, functions 97.39%. Frozen install, typecheck, build, tests, coverage gate, benchmark and real PostgreSQL/MySQL/MariaDB harnesses passed. Native SQLite tests ran in the matrix. Real MySQL 8.4.4 and MariaDB 11.4.5 TLS metadata-only tests passed with pinned IP/CA/client, least privilege and denial checks. [Quality 46794300093](https://github.com/Drako01/persistivo/actions/runs/46794300093) also succeeded with real server disconnection, no replay and owned cleanup.
- Code checkpoint `6ce9c220d3c9b9cab593516fbe8412a62f981aed`: [Quality 46795096928](https://github.com/Drako01/persistivo/actions/runs/46795096928). This is the final expanded code qualification (including native lock contention and localized failure taxonomy). Consult the actual run conclusion; do not infer PASS from its existence. The documentation-only successor must also satisfy the required matrix before integration.
- Prior PostgreSQL PR #28 baseline: [Quality 46775512653](https://github.com/Drako01/persistivo/actions/runs/46775512653).
- Real image digests: MySQL 8.4.4 sha256:23818b7d7de427096ab1427b2e3d9d5e14a5b933f9a4431a482d6414bc879091; MariaDB 11.4.5 sha256:49117dcc565cf51aa57ac5fca59ab31213402ff0eae6ffc13c46a37b938f7e4b. SQLite native 3.49.1 on Node 22.16. PostgreSQL 16.16.
- Incident corrections: WAL residuals fixed by native checkpoint and journal mode transition; MySQL native client version option compatibility fixed with isolated environment; unknown transport failure remains INCONCLUSIVE, not a confirmed SQL rejection. No threshold was reduced.
- [Multi-engine acceptance matrix](MULTI_ENGINE_QUALIFICATION.md) links code, real harnesses and explicit unsupported boundaries. Scope is the restricted, owned, synthetic runtime; no arbitrary SQL, unverified source writes, unknown file removal or automatic replay. SQLite host cgroup/RAM limits are not claimed; native work is bounded by typed fixture limits, file size, statement count and timeouts, with cancellation between native statements. Windows interrupted ownership recovery stays blocked.
- Owner-only gates remain NOT RUN: actual owner-host Docker configuration, actual VS Code Extension Host interaction and installed VSIX. No production readiness or release certification follows from CI; PRODUCTION_GO=NO.

## Exact next action
Verify final code run and documentation HEAD required checks; fix only actual regressions before opening the single PR #29. Inspect main protection and enable AutoMerge only through supported protected integration. Do not bypass, publish or start #30.

</details>
