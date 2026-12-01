# Typed runtime journal and qualification

`node tools/postgres/qualify-runtime.mjs ROOT DRAFT --typed-fixture` is explicit interactive Linux-only qualification. Both SHA-256 reviews include the exact fixed typed program. The child journal is bound to the parent run, config, target and execution review digests. No workspace SQL or typed JSON is executed. Existing default runtime remains unchanged. Parent must be persistently journaled, and each command checks current configuration, daemon, ownership and isolation. Unknown transport status is inconclusive; never retry automatically. This is group-level intent/observation, not per-statement server telemetry.

`pnpm persistivo typed-review ROOT RUNID` (exit 4) validates the chain, observed groups and parent claim; missing/unknown outcome or parent is not a green release. Local journal is unauthenticated; no cleanup or resume authority. Linux SQL smoke uses the same journal in a private cluster with no Docker parent. Actual Docker remains NOT RUN until independently qualified.

The repaired catalog capture script is exercised by a restricted metadata-only role on the same disposable CI cluster. No SELECT on business rows, writes, DDL, temp creation or role escalation allowed; test changes read-only default off to prove actual privileges. System schema scope rejected. External source access remains blocked. No publication.

A separate explicit local VS Code smoke harness validates basic central panel lifecycle when run in an installed Extension Host; it is not an Activity Bar click/visual E2E or VSIX qualification. No runtime UI execution button was introduced.
