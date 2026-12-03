# M3 — Isolated Migration Rehearsal (development)

Target version: 0.3.0. Branch-only implementation, qualification pending. See [master checklist](upgrades/CHECKLIST.md) and [continuity](CONTINUITY_STATE.md).

## Execution and authority

- SourceReadOnly and OwnedDisposable are distinct opaque process-local authorities. Source access is metadata-only; DNS/profile is revalidated before connecting. Rehearsal uses only verified disposable targets.
- Provision and execute are separately approved. Exact digests, expiry and one-use approval bind the plan. Root claims exclude concurrent local processes in the same host/PID namespace; dead claims are not cleanup authority. No automatic replay or retry.
- Docker requires a trusted local daemon, pinned image digest and verified isolation. No implicit pull/reconnect. Private per-resource intents precede creation; final receipts record exact identities. Recovery revalidates receipts, project/plan, daemon and ownership; when a create response is lost, only an exact unique nonce-bound candidate is eligible after new approval. Unknown residue is never marked clean.
- SQLite uses fresh owned file identities and per-resource checkpoints. Unbound partial provisioning can clean only verified identities; the outcome remains partial. Interrupted cleanup on Windows remains blocked.

## Fixtures and observations

Optional commerce fixture: schemaVersion 1, seed, UTC clock, 8–20 rows and profile commerce or duplicate-reference. It generates synthetic tenants, orders, payments, FKs, nulls, duplicates and invariants. PostgreSQL has an optional commerceFixture on its config; MySQL/MariaDB/SQLite use fixture on their relational plan. PostgreSQL/MySQL/MariaDB use native DECIMAL(12,2); SQLite uses exact integer minor units. No production rows or dumps.

Journal v2 records provisioning intent/result, per-statement intent/observation, source SHA and pointer for relational operations, bounded failures, snapshot hashes and cleanup start/result. Historical journals remain readable but do not grant authority. PostgreSQL snapshot artifacts bind the baseline and exact child statement journal chain. Snapshots use bounded catalog/data digests, not raw rows, and the M2 comparator for observed drift. Incomplete observations cannot qualify a successful rehearsal.

The CLI supports explicit digest challenges with --approval-stdin for rehearsal commands, never approve-all. PostgreSQL workspace commands reuse the owned workspace runner. Recovery always requires fresh consent and does not replay SQL.

## Qualification

After code completion follow [Linux/WSL](tests/LINUX-WSL.md) and [Windows](tests/WINDOWS.md). Run new regression suite, complete real-engine matrix, quality and installed VSIX on exact clean SHA. New code remains NOT_RUN; publication not authorized. Historical owner results and outstanding integration/verification are recorded in continuity.

## Evidence binding and interrupted operations

Relational evidence binds the approved plan, observed statement order and phase snapshots. PostgreSQL binds its exact child statement chain and baseline; failed snapshots carry INCOMPLETE rather than a fabricated unchanged outcome. Expected constraint rejection probes record expected and observed SQLSTATE/extended code plus unchanged data/schema. A separately approved cleanup attempt has its own intent/result chain and is available through cleanup-review; it cannot authorize replay or release. Operator workspace tools share the CLI/service path.

The explicit Linux harness tools/relational/test-abrupt-provisioning.mjs exercises process exit after provisioning and before execution, followed by denial and fresh approval. It preserves recovery material on failure. The test does not establish coverage of every intermediate create/receipt failure. All new tests are NOT_RUN on the current revision. See continuity for remaining implementation/qualification status.
