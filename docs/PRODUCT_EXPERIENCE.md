# Complete Product Experience — implementation evidence

This branch extends the already merged Multi-Engine Architecture. All four engines retain their qualified restricted execution and read-only contracts. No runtime permission has been widened to make UI actions easier.

| Area               | Implementation                                                                                                    | Verification                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Central navigation | product-navigation, panel, host, product-controls; nine views, filtering, retained selection                      | product-navigation tests; real host pending            |
| Onboarding         | onboarding, engine-project-config, engine-config-publication; create-only reviewed configuration                  | engine-config-publication and product-experience tests |
| Inspection         | product-result, finding-source, native verified editor selection                                                  | finding-source and product-experience tests            |
| Plan and evidence  | bounded stage/check/diff/catalog/history/ledger projections, existing explicit native preview                     | product-experience tests; end-to-end UI pending        |
| Runtime progress   | operation-progress observer after journal persistence, all four adapters, host cancellation exclusion             | operation-progress and extension-host-contract tests   |
| Settings           | native language choice, project picker, exact-digest removal of redacted review archive only                      | existing archive safety and product controls tests     |
| Security           | strict nonce + allowlisted control messages, source hashes, local workspace trust, bounded sanitized presentation | product tests and prior negative runtime suite         |
| Host acceptance    | tools/vscode/host-smoke.cjs, existing isolated profile and installed smoke harness                                | NOT RUN here                                           |

## Qualification boundary

2026-12-02 local verification: real Extension Host and exact installed VSIX smokes PASS on Windows.
The real run exposed a Windows URI drive-letter mismatch that blocked configured analysis; the host
now normalizes only that spelling before the unchanged filesystem guards. The installed candidate
matched all 254 files before and after loading its installed bytes. Exact SHA-256, commands and the
distinction between remote-base CI and uncommitted corrections are in [continuity](CONTINUITY_STATE.md).
The installed smoke uses Extension Development Host; normal-mode installed usage is still pending.
No physical pointer, visual, accessibility, Docker or production claim follows from this result.

Run `pnpm test:host` with the existing documented executable argument, then verify actual Activity Bar pointer click, repeat navigation, full synthetic rehearsal, cancellation and residual handling, source navigation, all three locales, keyboard/focus, 200% zoom, light/dark/high-contrast themes, and actual screenshots against Vivativo. A Node contract test or conceptual screenshot cannot replace the real Extension Host or installed VSIX. Manual visual acceptance and owner-host Docker remain outstanding. The new code is not a production qualification claim. PRODUCTION_GO=NO.

See [continuity](CONTINUITY_STATE.md) for the exact current code checkpoint and actual CI state.

## Complete Product Experience — consolidated implementation checkpoint

Code checkpoint: `1b4da59e61b832c23be657fd20b6dcce0deb0c7c`. Branch `feat/complete-product-experience-30`. The owner requested consolidated validation after implementation rather than per-increment validation.

- Project-bound nine-section result navigation, search, keyboard focus restoration, editor-edit invalidation, explicit environment and next-action labels; no sidebar dashboard.
- Four-engine onboarding, exact config binding and conflict detection; reviewed create-only configuration, configured-project command, project picker, language preference, offline SecretStorage management and hash-bound archive removal.
- PostgreSQL catalog and drift components, imported/live read-only catalog projection; relational and framework dependency graphs with accessible table alternative; static risk totals and exact SQL source navigation, including framework exports; migration baseline differences and ledger review.
- Runtime phase and checkpoint progress, cancellation exclusion and residual notice; plans, synthetic integrity checks, recovery snapshots, journal/history drilldown, comparison and native evidence formats. All display-summary exports remain release INCONCLUSIVE and non-executable.
- Tests for domain projection, project configuration, native source capabilities, history, credential scope, host flows, client syntax and view isolation. Real host and installed harnesses now create an isolated SQLite fixture and invoke actual offline analysis through the public command. Workspace trust is disabled only in the temporary smoke-test instance; production Workspace Trust checks remain unchanged.

Validation commands: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage:gate`, `pnpm test:benchmark`; required Quality matrix and existing engine harnesses. Previous complete baseline [Quality 46891382913](https://github.com/Drako01/persistivo/actions/runs/46891382913) at `0fbd88910b9806f6314b8b8a424296915a8f745c` passed all three platforms. Subsequent candidate typecheck failure was a widened history discriminator; fixed at `c88e72cf125b90e5a76f4047bf03817b7012d7ea`. Final code run [Quality 46898516020](https://github.com/Drako01/persistivo/actions/runs/46898516020) was in progress at checkpoint; not claimed PASS. Documentation successor must pass required CI as well. Owner-local real Extension Host/installed VSIX, Docker and visual/accessibility acceptance remain NOT RUN. Do not certify 100% functional acceptance or production readiness without evidence. PRODUCTION_GO=NO. No package #31 or scheduled automation.
