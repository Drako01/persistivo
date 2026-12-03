# PostgreSQL static intelligence candidate

Offline only. Grammar recognizes restricted single-action ALTER TABLE, simple CREATE/DROP INDEX and unfiltered scalar UPDATE/DELETE. No execution or server validation. Unknown SQL remains unsupported; expressions, arbitrary predicates, multi-action ALTER and complex index syntax remain outside the grammar. Static risk findings have rule version, qualitative severity, SHA-256 and source spans; no actual loss, timing or production downtime claim. Waivers bind exact rule/version/hash/span/expiry and cannot enable execution; critical destructive rules and unknown grammar cannot be waived.

Declared metadata comparison preserves identity and scope; missing partial metadata is unknown, not proof of removal. FK graph resolves only declared validated primary/unique targets; residual nodes can be cycles or blocked dependents. Ledger accepts explicit ordered metadata, never reads or edits a live ledger. Matching metadata never proves actual database state.

CLI discovery and central panel expose aggregate static risk; UI details, live read-only catalog/ledger integration, complete parser and E2E remain pending. Commands: pnpm install --frozen-lockfile; pnpm typecheck; pnpm test. Candidate NOT RUN.

## M2 / 0.2.0 — checkpoint 2026-12-03 UTC

Base: `1af4281700248e355ea7f2fc7a19fc668903273e` (PR #34); branch: `feat/m2-static-intelligence-020`.
RF-14.1/RF-14.2: shared iterative strongly connected component analysis corrects incomplete cycle membership in relational catalogs, with deterministic dependency-first ordering; regression tests for overlapping cycles, self-references and unresolved dependencies.
RF-15.2: direct policy evaluation now refuses ambiguous finding/waiver identities and protects critical, unknown and security findings even if a caller supplies a waivable flag. Regression tests added. No execution authority or release verdict changes.

Implementation checkpoint only, not a complete M2 delivery. New tests and qualification NOT_RUN: local Git checkout failed DNS resolution; pnpm unavailable. Continue reconciling RF-07–15, particularly engine-specific validation preconditions, partial metadata/drift, ledger semantics, UI/CLI and exact-head tests. No PR, no AutoMerge, no release; manifest remains 0.1.1. External F: plans unavailable; repository copies used. CODE_COMPLETE=NO; QUALIFICATION_GO=NO; PRODUCTION_GO=NO.
