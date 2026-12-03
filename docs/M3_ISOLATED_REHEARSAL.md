# M3 — Isolated Migration Rehearsal (development)

Target version: 0.3.0. Branch-only implementation; no release qualification. The authoritative pending criteria remain in [the master checklist](upgrades/CHECKLIST.md). See [continuity](CONTINUITY_STATE.md) for exact code SHA and remaining work.

## Execution and authority

- Keep source access metadata-only, offline by default. Rehearsals are disposable-owned targets only; the implementation does not accept an external database as an execution target.
- Provisioning and execution are separately approved; reject stale or altered plans. The process-local exclusion prevents overlapping operations on the same root. No automatic replay or retry after an unknown effect.
- Docker requires a trusted local daemon and approved image digest; no implicit pull or reconnect. Ownership is rechecked before cleanup. Partial provisioning without a complete receipt remains unknown, not authority to delete.
- SQLite uses fresh owned file identities. Interrupted cleanup on Windows remains blocked.

## Fixtures and observations

For the SQLite/MySQL/MariaDB relational plan, an optional `fixture` has schemaVersion 1, a seed, UTC clock, 8–20 rows and profile `commerce` or `duplicate-reference`. It generates only synthetic tenants, orders, payments and invariants. Monetary values are integer minor units; native decimal qualification and PostgreSQL fixture parity remain pending.

Journal v2 records provisioning intent/result, per-statement intent/observation, snapshot hashes and cleanup start/result. Historical v1 remains readable without granting cleanup authority. Snapshot artifacts are bounded, scope-bound and contain redacted catalog and data digests, not raw business rows. The M2 catalog comparator provides observed drift, not a prediction or proof of complete effects. Evidence reader verifies artifact bytes and stage digests; incomplete observations cannot qualify a successful rehearsal.

The CLI supports explicit digest challenges with `--approval-stdin` for rehearsal commands. A caller must explicitly approve the exact digest displayed for each phase; no approve-all flag. PostgreSQL workspace commands reuse the existing owned workspace runner. New CLI and runtime contracts are not yet qualified.

## Qualification

After code completion, follow [Linux/WSL](tests/LINUX-WSL.md) and the Windows guide in that directory. Run the new regression suite after `pnpm build`, then the complete real-engine matrix, quality, installed VSIX and exact artifact verification. Do not use live production credentials or dumps. All new gates are NOT_RUN; publication is not authorized.
